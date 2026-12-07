#!/usr/bin/env bash
# Compatibilidade com o atalho antigo "SIPRE - Administração": abre a mesma janela do SIPRE, na administração.
export SIPRE_URL="${SIPRE_URL:-http://localhost:3000/admin?cheia=1}"
exec "$(dirname "$(readlink -f "$0")")/abrir-painel.sh"
