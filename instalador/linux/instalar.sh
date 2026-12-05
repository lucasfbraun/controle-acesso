#!/usr/bin/env bash
# Instalador do SIPRE para Ubuntu (22.04 ou mais novo, x86_64). Funciona sem internet.
#
#   sudo bash instalar.sh
#
# O que faz:
#   - copia o sistema para /opt/sipre (código legível só pelo serviço, dados em /opt/sipre/data);
#   - usa o Node.js 22 que vem no pacote (não depende do Node do sistema);
#   - cria o usuário de sistema "sipre" e o serviço systemd "sipre" (sobe sozinho ao ligar,
#     reinicia se cair, logs em: journalctl -u sipre);
#   - pergunta senha inicial do admin, licenciamento e senha de backup (se não vierem embutidos);
#   - impede a máquina de suspender, libera as portas no firewall (se o ufw estiver ativo);
#   - para o usuário da tela: atalhos "SIPRE - Administração" e "SIPRE - Painel de Retirada"
#     na Área de Trabalho e no menu, painel abrindo sozinho em tela cheia ao entrar e,
#     se escolhido, login automático.
#
# Pode ser executado de novo para ATUALIZAR: mantém data/ e config.json.
#   - atualizações por pacote assinado (Admin → Diagnóstico): unidade sipre-atualizar (root) confere a assinatura
#     com /etc/sipre/chave-publica, troca o programa e volta à versão anterior se o servidor não subir;
#   - opcional: tira o sudo do usuário da tela (a escola não vira administradora da máquina).
# Respostas sem perguntar (testes/automação): SIPRE_USUARIO_TELA, SIPRE_AUTOLOGIN=s|n, SIPRE_FUSO=<fuso|manter>,
# SIPRE_TIRAR_SUDO=s|n.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then exec sudo -E bash "$0" "$@"; fi

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESTINO=/opt/sipre
SERVICO=sipre
CONTA=sipre
BACKUP=/srv/sipre-backup
GRUPO_BACKUP=sipre-backup
TELA=/usr/local/lib/sipre        # atalhos e scripts da tela (legíveis pelo usuário da tela)
PORTA=3000
NODE="$DESTINO/node/bin/node"

ok()    { printf ' \033[32m[ok]\033[0m %s\n' "$*"; }
aviso() { printf ' \033[33m[aviso]\033[0m %s\n' "$*"; }
falha() { printf ' \033[31m[erro]\033[0m %s\n' "$*" >&2; exit 1; }
perguntar() { # perguntar "texto" "padrão" -> resposta em $RESP
  local t="$1" p="${2:-}"
  if [ -t 0 ]; then read -r -p " $t " RESP || RESP=""; else read -r RESP || RESP=""; echo " $t $RESP"; fi
  RESP="${RESP:-$p}"
}
sim() { case "${1,,}" in s|sim|y|yes) return 0;; *) return 1;; esac; }

echo
echo " ==============================================="
echo "  SIPRE - Sistema Integrado de Proteção e"
echo "  Retirada Escolar · instalação no Linux"
echo " ==============================================="
echo

# ---------- Verificações ----------
[ "$(uname -m)" = "x86_64" ] || falha "Este pacote é para computadores de 64 bits (x86_64). Esta máquina é $(uname -m)."
[ -d /run/systemd/system ] || falha "systemd não encontrado (necessário para iniciar o serviço com a máquina)."
[ -d "$AQUI/app/src" ] || falha "Pasta app/ não encontrada ao lado do instalar.sh. Extraia o pacote inteiro antes de instalar."
PACOTE_NODE="$(ls "$AQUI"/node-v22.*-linux-x64.tar.xz 2>/dev/null | sort | tail -n1 || true)"
[ -n "$PACOTE_NODE" ] || falha "Node.js embutido (node-v22.*-linux-x64.tar.xz) não encontrado no pacote."
command -v tar >/dev/null && command -v xz >/dev/null || falha "Os comandos tar e xz são necessários (sudo apt install xz-utils)."
ATUALIZACAO=0; [ -f "$DESTINO/config.json" ] && ATUALIZACAO=1

# ---------- Perguntas (todas antes de qualquer alteração) ----------
USUARIO_TELA="${SIPRE_USUARIO_TELA:-${SUDO_USER:-}}"
if [ -z "${SIPRE_USUARIO_TELA:-}" ]; then
  perguntar "Usuário do Ubuntu que fica logado na tela da escola [${USUARIO_TELA:-nenhum}]:" "$USUARIO_TELA"
  USUARIO_TELA="$RESP"
fi
if [ -n "$USUARIO_TELA" ] && ! id "$USUARIO_TELA" >/dev/null 2>&1; then falha "Usuário \"$USUARIO_TELA\" não existe."; fi
[ "$USUARIO_TELA" = "root" ] && falha "Use um usuário comum para a tela, não o root."

AUTOLOGIN="n"
if [ -n "$USUARIO_TELA" ]; then
  if [ -n "${SIPRE_AUTOLOGIN:-}" ]; then AUTOLOGIN="$SIPRE_AUTOLOGIN"; else
    echo
    echo " Login automático: ao ligar (inclusive depois de queda de energia), o Ubuntu entra direto"
    echo " no usuário \"$USUARIO_TELA\" e o painel de retirada abre sozinho. Sem ele, alguém precisa"
    echo " digitar a senha do Ubuntu toda vez que a máquina ligar."
    perguntar "Ativar login automático do usuário \"$USUARIO_TELA\"? [S/n]" "s"; AUTOLOGIN="$RESP"
  fi
fi

TIRAR_SUDO="n"
if [ -n "$USUARIO_TELA" ] && id -nG "$USUARIO_TELA" | tr ' ' '\n' | grep -qx sudo; then
  OUTROS_ADM="$(getent group sudo | cut -d: -f4 | tr ',' '\n' | grep -vx "$USUARIO_TELA" | grep -v '^$' || true)"
  if [ -n "${SIPRE_TIRAR_SUDO:-}" ]; then TIRAR_SUDO="$SIPRE_TIRAR_SUDO"; else
    echo
    echo " Proteção: o usuário \"$USUARIO_TELA\" é ADMINISTRADOR (sudo) desta máquina. Quem usar a tela da escola"
    echo " poderia ler o programa e os dados. O recomendado é a escola usar um usuário comum e o administrador"
    echo " ser uma conta só sua."
    if [ -n "$OUTROS_ADM" ]; then
      echo " Outras contas administradoras: $(echo $OUTROS_ADM | tr '\n' ' ')"
      perguntar "Tirar o sudo de \"$USUARIO_TELA\"? (você continua administrando pela outra conta) [S/n]" "s"; TIRAR_SUDO="$RESP"
    else
      echo " Não há outra conta administradora. Antes, crie a sua (ex.: sudo adduser suporte && sudo usermod -aG sudo suporte)"
      echo " e rode a instalação de novo para tirar o sudo da escola."
    fi
  fi
  if sim "$TIRAR_SUDO" && [ -z "$OUTROS_ADM" ]; then falha "Não dá para tirar o sudo de \"$USUARIO_TELA\": não existe outra conta administradora."; fi
fi

FUSO_ATUAL="$(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null || echo desconhecido)"
NOVO_FUSO=""
if [ -n "${SIPRE_FUSO:-}" ]; then [ "$SIPRE_FUSO" != "manter" ] && NOVO_FUSO="$SIPRE_FUSO"; else
  echo
  echo " Fuso horário atual: $FUSO_ATUAL (os horários de saída e atrasos dependem dele)."
  perguntar "Fuso correto (Enter mantém; ex.: America/Sao_Paulo, America/Manaus):" ""
  NOVO_FUSO="$RESP"
fi
if [ -n "$NOVO_FUSO" ] && [ ! -e "/usr/share/zoneinfo/$NOVO_FUSO" ]; then falha "Fuso \"$NOVO_FUSO\" não existe."; fi
echo

# ---------- Parar versão anterior ----------
systemctl stop sipre-atualizar.path 2>/dev/null || true
if systemctl list-unit-files "$SERVICO.service" >/dev/null 2>&1 && systemctl is-active --quiet "$SERVICO"; then
  systemctl stop "$SERVICO"; ok "Serviço anterior parado para atualizar."
fi

# ---------- Usuário do serviço ----------
if ! id "$CONTA" >/dev/null 2>&1; then
  useradd --system --home-dir "$DESTINO" --no-create-home --shell /usr/sbin/nologin "$CONTA"
  ok "Usuário de sistema \"$CONTA\" criado (sem login, só para rodar o serviço)."
fi
getent group "$GRUPO_BACKUP" >/dev/null || groupadd --system "$GRUPO_BACKUP"
usermod -aG "$GRUPO_BACKUP" "$CONTA"

# ---------- Arquivos ----------
mkdir -p "$DESTINO"
for d in src public tools docs linux node .nova .anterior; do rm -rf "${DESTINO:?}/$d"; done
cp -a "$AQUI/app/." "$DESTINO/"
mkdir -p "$DESTINO/node"
tar -xJf "$PACOTE_NODE" -C "$DESTINO/node" --strip-components=1
[ -f "$AQUI/embutido.json" ] && cp "$AQUI/embutido.json" "$DESTINO/embutido.json"
"$NODE" -e 'const [a,b,c]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=5)?0:1)' || falha "Node.js embutido inválido."
ok "Sistema copiado para $DESTINO (Node.js $("$NODE" -v) embutido)."

# ---------- Configuração (senha do admin, licenciamento, backup) ----------
echo
(cd "$DESTINO" && CONFIG="$DESTINO/config.json" "$NODE" tools/instalar.js)
rm -f "$DESTINO/embutido.json"
echo

# Chave pública para conferir atualizações: fora do alcance do serviço (root, em /etc).
CHAVE_PUB="$("$NODE" -e 'try{process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).licenca?.chavePublica||"")}catch{}' "$DESTINO/config.json")"
mkdir -p /etc/sipre
if [ -n "$CHAVE_PUB" ]; then printf '%s\n' "$CHAVE_PUB" > /etc/sipre/chave-publica; chmod 644 /etc/sipre/chave-publica; ok "Chave pública do fornecedor registrada (licenças e atualizações)."
else aviso "Sem chave pública Ed25519: tokens novos e atualizações assinadas não serão aceitos (npm run licenca:configurar)."; fi

# Permissões: o código é do root e só o serviço (grupo sipre) lê — o usuário da tela não abre /opt/sipre.
# Dados e config.json só do usuário sipre.
chown -R root:"$CONTA" "$DESTINO"
find "$DESTINO" -type d -exec chmod 750 {} +
find "$DESTINO" -type f -exec chmod 640 {} +
chmod 750 "$DESTINO"/node/bin/* "$DESTINO"/linux/*.sh
mkdir -p "$DESTINO/data"
chown -R "$CONTA:$CONTA" "$DESTINO/data" "$DESTINO/config.json"
chmod 700 "$DESTINO/data"; chmod 600 "$DESTINO/config.json"
# Pasta de backup: o serviço grava; o grupo sipre-backup (usuário da tela) só lê, para copiar ao pendrive.
# Os backups são criptografados (só abrem com a senha de backup).
mkdir -p "$BACKUP"; chown "$CONTA:$GRUPO_BACKUP" "$BACKUP"; chmod 2750 "$BACKUP"
find "$BACKUP" -type f -exec chown "$CONTA:$GRUPO_BACKUP" {} + -exec chmod 640 {} +
if [ -n "$USUARIO_TELA" ]; then
  usermod -aG "$GRUPO_BACKUP" "$USUARIO_TELA"
  gpasswd -d "$USUARIO_TELA" "$CONTA" >/dev/null 2>&1 || true   # versões antigas davam acesso ao grupo do serviço
fi
# Scripts e ícone da tela num lugar legível por todos (o /opt/sipre não é)
mkdir -p "$TELA"
install -m 755 "$DESTINO/linux/abrir-painel.sh" "$DESTINO/linux/abrir-admin.sh" "$TELA/"
install -m 644 "$DESTINO/linux/sipre.png" "$TELA/sipre.png"
ok "Permissões ajustadas (programa, dados e config.json acessíveis só pelo serviço; backup em $BACKUP)."

# ---------- Serviço systemd ----------
cat > "/etc/systemd/system/$SERVICO.service" <<EOF
[Unit]
Description=SIPRE - Sistema Integrado de Protecao e Retirada Escolar
Wants=network-online.target
After=network-online.target time-sync.target

[Service]
Type=simple
User=$CONTA
Group=$CONTA
WorkingDirectory=$DESTINO
Environment=NODE_ENV=production
ExecStart=$NODE --no-warnings=ExperimentalWarning $DESTINO/src/server.js
Restart=always
RestartSec=3
TimeoutStopSec=15
# Proteções: o serviço não ganha privilégios nem enxerga as pastas pessoais
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true
UMask=0027

[Install]
WantedBy=multi-user.target
EOF
# Aplicador de atualizações (root): disparado quando o servidor deixa um pacote conferido em data/atualizacao/
cat > /etc/systemd/system/sipre-atualizar.path <<EOF
[Unit]
Description=SIPRE - aguarda pacote de atualizacao assinado

[Path]
PathExists=$DESTINO/data/atualizacao/pendente.sipre

[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/sipre-atualizar.service <<EOF
[Unit]
Description=SIPRE - aplicar atualizacao assinada

[Service]
Type=oneshot
ExecStart=$NODE --no-warnings=ExperimentalWarning $DESTINO/tools/aplicar-atualizacao.js
TimeoutStartSec=10min
EOF
systemctl daemon-reload
systemctl enable "$SERVICO" sipre-atualizar.path >/dev/null 2>&1
systemctl restart "$SERVICO"
systemctl restart sipre-atualizar.path
ok "Serviço \"$SERVICO\" instalado: inicia sozinho ao ligar e reinicia se cair."
ok "Atualizações assinadas: Admin → Diagnóstico → Atualizar sistema (volta à versão anterior se falhar)."

# ---------- Máquina sempre disponível ----------
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null 2>&1 || true
ok "Suspensão/hibernação desativadas (o servidor precisa ficar ligado)."
if [ -n "$NOVO_FUSO" ]; then timedatectl set-timezone "$NOVO_FUSO" && ok "Fuso horário: $NOVO_FUSO."; fi
timedatectl set-ntp true >/dev/null 2>&1 || true
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow 3000/tcp comment 'SIPRE' >/dev/null; ufw allow 3443/tcp comment 'SIPRE HTTPS' >/dev/null
  ok "Firewall (ufw): portas 3000 e 3443 liberadas."
fi

# ---------- Tela: atalhos, painel automático e login automático ----------
if [ -n "$USUARIO_TELA" ]; then
  CASA="$(getent passwd "$USUARIO_TELA" | cut -d: -f6)"
  UID_TELA="$(id -u "$USUARIO_TELA")"
  como() { sudo -u "$USUARIO_TELA" -H "$@"; }
  MESA="$(como xdg-user-dir DESKTOP 2>/dev/null || true)"
  [ -n "$MESA" ] && [ "$MESA" != "$CASA" ] || MESA="$CASA/Desktop"
  APPS="$CASA/.local/share/applications"
  AUTO="$CASA/.config/autostart"
  como mkdir -p "$MESA" "$APPS" "$AUTO"

  atalho() { # atalho <arquivo> <nome> <comando> <comentário>
    cat <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=$2
Comment=$4
Exec=$3
Icon=$TELA/sipre.png
Terminal=false
Categories=Education;
StartupNotify=true
EOF
  }
  atalho x "SIPRE - Administração" "$TELA/abrir-admin.sh" "Cadastros, dispositivos, histórico e configurações" > /tmp/sipre-admin.desktop
  atalho x "SIPRE - Painel de Retirada" "$TELA/abrir-painel.sh" "Fila de retirada em tela cheia" > /tmp/sipre-painel.desktop
  for f in sipre-admin sipre-painel; do
    install -o "$USUARIO_TELA" -g "$USUARIO_TELA" -m 755 "/tmp/$f.desktop" "$MESA/$f.desktop"
    install -o "$USUARIO_TELA" -g "$USUARIO_TELA" -m 644 "/tmp/$f.desktop" "$APPS/$f.desktop"
  done
  { cat /tmp/sipre-painel.desktop; echo "X-GNOME-Autostart-enabled=true"; echo "X-GNOME-Autostart-Delay=5"; } > /tmp/sipre-painel-auto.desktop
  install -o "$USUARIO_TELA" -g "$USUARIO_TELA" -m 644 /tmp/sipre-painel-auto.desktop "$AUTO/sipre-painel.desktop"
  rm -f /tmp/sipre-admin.desktop /tmp/sipre-painel.desktop /tmp/sipre-painel-auto.desktop
  # Marca os atalhos da Área de Trabalho como confiáveis (se o usuário estiver com a sessão aberta agora;
  # senão o abrir-painel.sh faz isso no próximo login).
  if [ -S "/run/user/$UID_TELA/bus" ]; then
    for f in sipre-admin sipre-painel; do
      como env DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$UID_TELA/bus" gio set "$MESA/$f.desktop" metadata::trusted true 2>/dev/null || true
    done
  fi
  ok "Atalhos criados em $MESA e no menu de aplicativos; o painel abre sozinho ao entrar no usuário \"$USUARIO_TELA\"."

  if sim "$AUTOLOGIN"; then
    GDM=/etc/gdm3/custom.conf
    if [ -f "$GDM" ]; then
      cp -n "$GDM" "$GDM.antes-sipre" 2>/dev/null || true
      "$NODE" -e '
        const fs = require("fs"), [arq, u] = process.argv.slice(1);
        let t = fs.readFileSync(arq, "utf8").split("\n").filter((l) => !/^\s*#?\s*AutomaticLogin(Enable)?\s*=/.test(l));
        let i = t.findIndex((l) => /^\s*\[daemon\]\s*$/.test(l));
        if (i < 0) { t.unshift("[daemon]"); i = 0; }
        t.splice(i + 1, 0, "AutomaticLoginEnable=true", "AutomaticLogin=" + u);
        fs.writeFileSync(arq, t.join("\n"));' "$GDM" "$USUARIO_TELA"
      ok "Login automático ativado para \"$USUARIO_TELA\" (backup em $GDM.antes-sipre)."
    else
      aviso "GDM não encontrado: ative o login automático em Configurações → Usuários."
    fi
  fi
else
  aviso "Sem usuário da tela: atalhos e painel automático não foram criados."
fi

# ---------- Usuário da tela sem sudo ----------
if sim "$TIRAR_SUDO"; then
  gpasswd -d "$USUARIO_TELA" sudo >/dev/null && ok "Sudo removido de \"$USUARIO_TELA\" (vale no próximo login). Administre pela sua conta."
fi

# ---------- Conferência ----------
echo
printf ' Aguardando o servidor responder'
for _ in $(seq 1 30); do
  if "$NODE" -e "fetch('http://127.0.0.1:$PORTA/api/identidade').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null; then
    echo; ok "Servidor no ar."; break
  fi
  printf '.'; sleep 1
done
if ! systemctl is-active --quiet "$SERVICO"; then
  echo; aviso "O serviço não está rodando. Veja: journalctl -u $SERVICO -n 50"
fi
IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo " ==============================================="
[ "$ATUALIZACAO" = 1 ] && echo "  SIPRE atualizado." || echo "  SIPRE instalado."
echo "  Administração:  http://localhost:$PORTA/admin"
echo "  Painel:         http://localhost:$PORTA/painel.html"
[ -n "$IP" ] && echo "  Na rede:        http://$IP:$PORTA/admin"
echo "  Logs:           journalctl -u $SERVICO -f"
echo "  Backups:        $BACKUP (escolha esta pasta em Admin → Backup)"
echo " ==============================================="
[ -n "$USUARIO_TELA" ] && echo " Reinicie a máquina (sudo reboot) para conferir: serviço, login e painel devem subir sozinhos."
echo
