#!/usr/bin/env bash
# Abre a Administração do SIPRE no navegador padrão (janela normal, separada do painel).
exec xdg-open "${SIPRE_URL:-http://localhost:3000/admin}"
