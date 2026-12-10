#!/usr/bin/env bash
# Remove o SIPRE desta máquina por completo, sem deixar vestígios da instalação:
#   programa e dados (/opt/sipre: cadastros, fotos, histórico, config), backups (/srv/sipre-backup e a pasta
#   escolhida no admin), serviços systemd, chave pública (/etc/sipre), scripts da tela (/usr/local/lib/sipre),
#   atalhos/início automático e perfil do navegador do painel de cada usuário, ajustes de tela feitos pelo painel
#   (descanso, bloqueio, notificações), login automático (volta o custom.conf de antes), suspensão/hibernação,
#   regras do firewall (ufw) e o usuário/grupos de sistema (sipre, sipre-backup).
#
#   sudo bash desinstalar.sh        (pede para digitar REMOVER)
#   SIPRE_CONFIRMAR=REMOVER sudo -E bash desinstalar.sh   (sem perguntar)
#
# Não é desfeito (mudanças do sistema que não são do SIPRE): fuso horário/NTP e o sudo retirado do usuário da tela.
set -uo pipefail
if [ "$(id -u)" -ne 0 ]; then exec sudo -E bash "$0" "$@"; fi
DESTINO=/opt/sipre
BACKUP=/srv/sipre-backup
TELA=/usr/local/lib/sipre
ok()    { printf ' \033[32m[ok]\033[0m %s\n' "$*"; }
aviso() { printf ' \033[33m[aviso]\033[0m %s\n' "$*"; }

echo
echo " ============================================="
echo "   SIPRE - desinstalação COMPLETA"
echo " ============================================="
echo " Serão apagados DEFINITIVAMENTE: cadastros, fotos, histórico, configurações, licenças"
echo " e os BACKUPS do SIPRE desta máquina. Se quiser guardar algo, copie um backup antes."
echo
C="${SIPRE_CONFIRMAR:-}"
if [ -z "$C" ]; then read -r -p " Para continuar, digite REMOVER: " C || C=""; fi
[ "$C" = "REMOVER" ] || { echo " Cancelado. Nada foi alterado."; exit 1; }

# Pasta de backup escolhida no admin (pode estar fora de /srv/sipre-backup): lê antes de apagar os dados
PASTA_EXTRA=""
if [ -f "$DESTINO/data/backup.json" ]; then
  PASTA_EXTRA="$(grep -o '"pasta"[[:space:]]*:[[:space:]]*"[^"]*"' "$DESTINO/data/backup.json" | sed 's/.*:[[:space:]]*"//; s/"$//')"
fi

# 1. Serviços
for u in sipre-atualizar.path sipre-atualizar.service sipre.service; do systemctl disable --now "$u" >/dev/null 2>&1 || true; done
rm -f /etc/systemd/system/sipre.service /etc/systemd/system/sipre-atualizar.path /etc/systemd/system/sipre-atualizar.service
rm -f /etc/systemd/system/*.wants/sipre*.service /etc/systemd/system/*.wants/sipre*.path
systemctl daemon-reload; systemctl reset-failed sipre.service sipre-atualizar.service >/dev/null 2>&1 || true
ok "Serviços removidos."

# 2. Processos que sobraram (servidor, aplicador, navegador do painel)
pkill -u sipre >/dev/null 2>&1 || true
pkill -f 'sipre-painel|share/sipre/painel-firefox|/usr/local/lib/sipre/' >/dev/null 2>&1 || true
sleep 1

# 3. Cada usuário: atalhos, início automático, perfil do navegador do painel e ajustes de tela do painel
for casa in /home/* /root; do
  [ -d "$casa" ] || continue
  dono="$(stat -c %U "$casa" 2>/dev/null || echo root)"
  tinha=0
  for f in "$casa"/.config/autostart/sipre-*.desktop "$casa"/.local/share/applications/sipre-*.desktop \
           "$casa"/Desktop/sipre-*.desktop "$casa"/"Área de Trabalho"/sipre-*.desktop "$casa"/"Área de trabalho"/sipre-*.desktop; do
    [ -e "$f" ] && { rm -f "$f"; tinha=1; }
  done
  mesa="$(sudo -u "$dono" -H xdg-user-dir DESKTOP 2>/dev/null || true)"
  if [ -n "$mesa" ] && [ -d "$mesa" ]; then for f in "$mesa"/sipre-*.desktop; do [ -e "$f" ] && { rm -f "$f"; tinha=1; }; done; fi
  for p in "$casa/.local/share/sipre" "$casa/snap/firefox/common/sipre-painel"; do [ -e "$p" ] && { rm -rf "$p"; tinha=1; }; done
  if [ "$tinha" = 1 ] && [ "$dono" != root ] && command -v gsettings >/dev/null; then
    # Volta ao padrão do Ubuntu o que o painel desligou (descanso de tela, bloqueio, notificações...)
    U="$(id -u "$dono")"
    rodar() { if [ -S "/run/user/$U/bus" ]; then sudo -u "$dono" -H env DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$U/bus" "$@";
              elif command -v dbus-run-session >/dev/null; then sudo -u "$dono" -H dbus-run-session -- "$@"; fi; }
    for k in "org.gnome.desktop.session idle-delay" "org.gnome.desktop.screensaver lock-enabled" \
             "org.gnome.desktop.screensaver idle-activation-enabled" "org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type" \
             "org.gnome.settings-daemon.plugins.power idle-dim" "org.gnome.desktop.notifications show-banners" \
             "com.ubuntu.update-notifier regular-auto-launch-interval"; do
      # shellcheck disable=SC2086
      rodar gsettings reset $k >/dev/null 2>&1 || true
    done
  fi
  [ "$tinha" = 1 ] && ok "Atalhos, painel automático, perfil do navegador e ajustes de tela removidos do usuário \"$dono\"."
done
rm -rf /tmp/sipre-* 2>/dev/null || true

# 4. Login automático: volta o arquivo de antes da instalação
GDM=/etc/gdm3/custom.conf
if [ -f "$GDM.antes-sipre" ]; then mv -f "$GDM.antes-sipre" "$GDM"; ok "Login automático desfeito (custom.conf de antes da instalação restaurado)."; fi

# 5. Suspensão/hibernação de volta
systemctl unmask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null 2>&1 || true
ok "Suspensão e hibernação liberadas de novo."

# 6. Firewall (só as regras com o comentário SIPRE)
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "SIPRE"; then
  for r in 3000/tcp 3443/tcp; do ufw delete allow "$r" >/dev/null 2>&1 || true; done
  ok "Regras do firewall (ufw) do SIPRE removidas."
fi

# 7. Backups (pasta padrão e a escolhida no admin: só os arquivos de backup do SIPRE)
rm -rf "$BACKUP"
if [ -n "$PASTA_EXTRA" ] && [ -d "$PASTA_EXTRA" ] && [ "$PASTA_EXTRA" != "/" ]; then
  find "$PASTA_EXTRA" -maxdepth 1 -type f -name 'backup_*.cabk' -delete 2>/dev/null || true
  rmdir "$PASTA_EXTRA" 2>/dev/null || true
  ok "Backups removidos ($BACKUP e $PASTA_EXTRA)."
else
  ok "Backups removidos ($BACKUP)."
fi

# 8. Programa, dados e arquivos do sistema
rm -rf "$DESTINO" /etc/sipre "$TELA"
ok "Programa, dados e configurações removidos ($DESTINO, /etc/sipre, $TELA)."

# 9. Usuário e grupos de sistema
userdel sipre >/dev/null 2>&1 || true
for g in sipre-backup sipre; do groupdel "$g" >/dev/null 2>&1 || true; done
ok "Usuário e grupos de sistema \"sipre\" e \"sipre-backup\" removidos."

# Conferência final
RESTOU=""
for p in "$DESTINO" "$BACKUP" /etc/sipre "$TELA" /etc/systemd/system/sipre.service /etc/systemd/system/sipre-atualizar.path \
         /etc/systemd/system/sipre-atualizar.service "$GDM.antes-sipre"; do [ -e "$p" ] && RESTOU="$RESTOU $p"; done
id sipre >/dev/null 2>&1 && RESTOU="$RESTOU usuário-sipre"
getent group sipre-backup >/dev/null && RESTOU="$RESTOU grupo-sipre-backup"
getent group sipre >/dev/null && RESTOU="$RESTOU grupo-sipre"
compgen -G "/home/*/.config/autostart/sipre-*.desktop" >/dev/null && RESTOU="$RESTOU atalho-automatico"
compgen -G "/home/*/.local/share/applications/sipre-*.desktop" >/dev/null && RESTOU="$RESTOU atalho-menu"
compgen -G "/home/*/.local/share/sipre" >/dev/null && RESTOU="$RESTOU perfil-navegador"
systemctl is-enabled sleep.target 2>/dev/null | grep -q masked && RESTOU="$RESTOU suspensao-bloqueada"
echo
if [ -z "$RESTOU" ]; then
  ok "SIPRE removido por completo desta máquina."
else
  aviso "Não foi possível remover:$RESTOU"
  exit 2
fi
echo " Não foram alterados: fuso horário/NTP e o acesso de administrador (sudo) do usuário da tela."
