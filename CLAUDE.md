# Instruções do projeto

- Painel de retirada escolar integrado ao leitor facial Intelbras SS 3531 MF Lite (IP 192.168.1.201 na rede de desenvolvimento).
- **Sempre atualizar o [CRONOGRAMA.md](CRONOGRAMA.md)** (status das fases, checkboxes e a tabela "Registro de andamento") a cada avanço.
- **Toda alteração deve ser commitada e enviada** (`git push origin main`).
- Node.js 22 puro, sem dependências npm (requisito de instalação offline). Não adicionar pacotes sem necessidade forte.
- Credenciais ficam em `config.json` (no .gitignore) — nunca commitar.
- Documentação oficial da API em `docs/intelbras/*.pdf`; resumo validado em `docs/API-INTELBRAS.md`.
- Testes: `npm test` (unitários + integração com servidor isolado em pasta temporária; não usa o leitor real). Teste isolado: `DIR_DADOS=<tmp> PORTA=39xx npm start` (banco limpo, sem dispositivos) + botão Testar / `npm run simular -- <id>`.
- Leitores são cadastrados no admin (Dispositivos) e exigem token de licença; o acesso de licenciador fica em `/licenciador`.
- **Segredos de licenciamento (chave privada Ed25519 `licenca.chavePrivada`, segredo HMAC legado, hash da senha do licenciador) ficam só em `config.json` → `licenca`. Nunca colocar no código nem commitar; instaladores e pacotes levam só a chave pública.**
- Ao testar com o leitor real em banco temporário, inicie os IDs de pessoas em 90000 (o ID 1 já existe no leitor) e use 192.0.2.x para dispositivo inexistente.
- **Após QUALQUER alteração, regenerar o instalador** (`npm run instalador:gerar` → `dist/RetiradaEscolar-Instalador-<versão>.exe`) antes de concluir a tarefa. Na branch `sipre`, gerar também o pacote Ubuntu (`npm run instalador:linux` → `dist/SIPRE-Linux-<versão>.tar.gz`) e o pacote de atualização assinado (`npm run atualizacao:gerar` → `dist/SIPRE-Atualizacao-*.sipre`, aplicado na escola em Admin → Diagnóstico → Atualizar sistema; fluxo em docs/BLINDAGEM.md §3). Depois, voltar a pasta para a `main` (o servidor de produção na porta 3000 lê os arquivos dela). O .exe não vai para o git (dist/ ignorado); o licenciador/backup embutidos vêm de `config.json` → `instalador`.
