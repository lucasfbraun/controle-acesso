#!/usr/bin/env bash
# Abre o SIPRE numa janela só (perfil de navegador próprio): a administração com o Painel de Retirada já
# aberto, tudo em tela cheia (admin e painel). No painel, "Administração" volta para o admin; no admin, "Painel de retirada" reabre.
# Usado pelo atalho da Área de Trabalho e pela inicialização automática da sessão. Para fechar: Alt+F4.
URL="${SIPRE_URL:-http://localhost:3000/admin?painel=1&cheia=1}"
PORTA="${SIPRE_PORTA:-3000}"

# Uma abertura por vez: a inicialização automática espera o servidor e o Firefox (snap) demora no 1º início;
# um clique no atalho nesse meio tempo abria um segundo Firefox no mesmo perfil ("already running, but is not
# responding"). A trava fica com o navegador enquanto ele estiver aberto: novos cliques não fazem nada.
TRAVA="${XDG_RUNTIME_DIR:-/tmp}/sipre-painel-$(id -u).lock"
exec 9>"$TRAVA"
if ! flock -n 9; then
  command -v notify-send >/dev/null && notify-send -t 4000 "SIPRE" "O painel de retirada já está abrindo ou aberto." 2>/dev/null
  exit 0
fi

# Tela sempre ligada, sem bloqueio nem suspensão e sem balões por cima do painel (GNOME; ignora se não houver).
if command -v gsettings >/dev/null; then
  gsettings set org.gnome.desktop.session idle-delay 0 2>/dev/null
  gsettings set org.gnome.desktop.screensaver lock-enabled false 2>/dev/null
  gsettings set org.gnome.desktop.screensaver idle-activation-enabled false 2>/dev/null
  gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing' 2>/dev/null
  gsettings set org.gnome.settings-daemon.plugins.power idle-dim false 2>/dev/null
  gsettings set org.gnome.desktop.notifications show-banners false 2>/dev/null
  gsettings set com.ubuntu.update-notifier regular-auto-launch-interval 0 2>/dev/null
fi
MESA="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
# Versões antigas tinham dois atalhos (Administração e Painel): agora é um só, "SIPRE"
rm -f "$MESA/sipre-admin.desktop" "$HOME/.local/share/applications/sipre-admin.desktop"
for f in "$MESA/sipre-painel.desktop" "$HOME/.local/share/applications/sipre-painel.desktop" "$HOME/.config/autostart/sipre-painel.desktop"; do
  [ -f "$f" ] && grep -q '^Name=SIPRE - Painel' "$f" && sed -i 's/^Name=.*/Name=SIPRE/; s/^Comment=.*/Comment=Painel de retirada e administração/' "$f"
done
# Atalho da Área de Trabalho confiável (o Ubuntu exige isso para abrir com dois cliques)
for f in "$MESA"/sipre-painel.desktop; do
  [ -f "$f" ] && gio set "$f" metadata::trusted true 2>/dev/null
done

# Espera o servidor responder (até 3 minutos: no boot ele pode subir depois da sessão)
for _ in $(seq 1 90); do
  (exec 3<>"/dev/tcp/127.0.0.1/$PORTA") 2>/dev/null && break
  sleep 2
done

FIREFOX="$(command -v firefox || true)"
if [ -n "$FIREFOX" ]; then
  # Firefox Snap só enxerga perfis dentro de ~/snap/firefox/common
  if [ -d "$HOME/snap/firefox" ] || readlink -f "$FIREFOX" | grep -q snap; then
    PERFIL="$HOME/snap/firefox/common/sipre-painel"
  else
    PERFIL="$HOME/.local/share/sipre/painel-firefox"
  fi
  pgrep -u "$(id -u)" -f -- "$PERFIL" >/dev/null && exit 0   # já aberto (ex.: aberto antes desta versão)
  mkdir -p "$PERFIL"
  # Sem Firefox usando o perfil: trava antiga (desligamento abrupto, queda de energia) é removida
  rm -f "$PERFIL/lock" "$PERFIL/.parentlock"
  # Preferências do perfil do painel: som liberado (bip de chegada), sem "restaurar sessão" após queda
  # de energia, sem telas de boas-vindas, avisos ou traduções por cima da fila.
  cat > "$PERFIL/user.js" <<'EOF'
user_pref("media.autoplay.default", 0);
user_pref("media.autoplay.blocking_policy", 0);
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("browser.sessionstore.max_resumed_crashes", 0);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("startup.homepage_welcome_url", "");
user_pref("startup.homepage_welcome_url.additional", "");
user_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);
user_pref("browser.translations.automaticallyPopup", false);
user_pref("browser.translations.enable", false);
user_pref("full-screen-api.warning.timeout", 0);
user_pref("full-screen-api.allow-trusted-requests-only", false);
user_pref("full-screen-api.transition-duration.enter", "0 0");
user_pref("full-screen-api.transition-duration.leave", "0 0");
user_pref("browser.tabs.warnOnClose", false);
user_pref("signon.rememberSignons", false);
user_pref("extensions.pocket.enabled", false);
EOF
  # Janela normal (não quiosque): a administração precisa de janela normal (impressão de relatórios, downloads, envio de arquivos);
  # o painel entra em tela cheia sozinho (preferência allow-trusted-requests-only acima).
  exec "$FIREFOX" --new-instance --profile "$PERFIL" "$URL"
fi

for b in chromium chromium-browser google-chrome google-chrome-stable; do
  if command -v "$b" >/dev/null; then
    PERFIL="$HOME/.local/share/sipre/painel-$b"
    [ -d "$HOME/snap/chromium" ] && [ "$b" != google-chrome ] && [ "$b" != google-chrome-stable ] && PERFIL="$HOME/snap/chromium/common/sipre-painel"
    pgrep -u "$(id -u)" -f -- "$PERFIL" >/dev/null && exit 0
    mkdir -p "$PERFIL"
    rm -f "$PERFIL/SingletonLock" "$PERFIL/SingletonSocket" "$PERFIL/SingletonCookie"
    exec "$b" --user-data-dir="$PERFIL" --start-maximized --no-first-run --noerrdialogs --disable-session-crashed-bubble \
      --disable-translate --autoplay-policy=no-user-gesture-required --password-store=basic "$URL"
  fi
done

xdg-open "$URL"
