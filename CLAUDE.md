# Instruções do projeto

- Painel de retirada escolar integrado ao leitor facial Intelbras SS 3531 MF Lite (IP 192.168.1.201 na rede de desenvolvimento).
- **Sempre atualizar o [CRONOGRAMA.md](CRONOGRAMA.md)** (status das fases, checkboxes e a tabela "Registro de andamento") a cada avanço.
- **Toda alteração deve ser commitada e enviada** (`git push origin main`).
- Node.js 22 puro, sem dependências npm (requisito de instalação offline). Não adicionar pacotes sem necessidade forte.
- Credenciais ficam em `config.json` (no .gitignore) — nunca commitar.
- Documentação oficial da API em `docs/intelbras/*.pdf`; resumo validado em `docs/API-INTELBRAS.md`.
- Testes: `npm test`. Teste sem leitor: `LEITOR_HABILITADO=0 DIR_DADOS=<tmp> npm start` + `npm run simular -- <id>`.
