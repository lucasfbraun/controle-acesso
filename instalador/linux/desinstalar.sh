#!/usr/bin/env bash
# Remove o SIPRE desta máquina.
#   sudo bash /opt/sipre/linux/desinstalar.sh           → remove serviço, atalhos e o programa; MANTÉM data/ e config.json
#   sudo bash /opt/sipre/linux/desinstalar.sh --tudo    → apaga também cadastros, fotos, histórico e config (irreversível)
set -euo pipefail
if [ "$(id -u)" -ne 0 ]; then exec sudo bash "$0" "$@"; fi
DESTINO=/opt/sipre

systemctl disable --now sipre-atualizar.path sipre 2>/dev/null || true
rm -f /etc/systemd/system/sipre.service /etc/systemd/system/sipre-atualizar.path /etc/systemd/system/sipre-atualizar.service; systemctl daemon-reload
rm -rf /usr/local/lib/sipre /etc/sipre
for casa in /home/*; do
  rm -f "$casa"/.config/autostart/sipre-painel.desktop "$casa"/.local/share/applications/sipre-*.desktop
  for mesa in "$casa"/Desktop "$casa"/"Área de Trabalho" "$casa"/"Área de trabalho"; do rm -f "$mesa"/sipre-*.desktop; done
done
if [ "${1:-}" = "--tudo" ]; then
  read -r -p " Apagar TODOS os dados (cadastros, fotos, histórico, config)? Digite APAGAR: " c
  [ "$c" = "APAGAR" ] || { echo " Cancelado."; exit 1; }
  rm -rf "$DESTINO"
  echo " SIPRE removido por completo (os backups em /srv/sipre-backup foram mantidos)."
else
  for d in src public tools docs node linux .nova .anterior; do rm -rf "${DESTINO:?}/$d"; done
  echo " SIPRE removido. Dados mantidos em $DESTINO/data e $DESTINO/config.json (reinstalar reaproveita)."
fi
echo " Login automático, se ativado, continua em /etc/gdm3/custom.conf (backup: custom.conf.antes-sipre)."
