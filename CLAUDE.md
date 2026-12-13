# Instruções do projeto

- Painel de retirada escolar integrado ao leitor facial Intelbras SS 3531 MF Lite (IP 192.168.1.201 na rede de desenvolvimento).
- **Sempre atualizar o [CRONOGRAMA.md](CRONOGRAMA.md)** (status das fases, checkboxes e a tabela "Registro de andamento") a cada avanço.
- **Toda alteração deve ser commitada e enviada** (`git push origin <branch>`: `main` ou `sipre`, ver seção "Branches" abaixo).
- Node.js 22 puro, sem dependências npm (requisito de instalação offline). Não adicionar pacotes sem necessidade forte.
- Credenciais ficam em `config.json` (no .gitignore) — nunca commitar.
- Documentação oficial da API em `docs/intelbras/*.pdf`; resumo validado em `docs/API-INTELBRAS.md`.
- Testes: `npm test` (unitários + integração com servidor isolado em pasta temporária; não usa o leitor real). Teste isolado: `DIR_DADOS=<tmp> PORTA=39xx npm start` (banco limpo, sem dispositivos) + botão Testar / `npm run simular -- <id>`.
- Leitores são cadastrados no admin (Dispositivos) e exigem token de licença; o acesso de licenciador fica em `/licenciador`.
- **Segredos de licenciamento (chave privada Ed25519 `licenca.chavePrivada`, segredo HMAC legado, hash da senha do licenciador) ficam só em `config.json` → `licenca`. Nunca colocar no código nem commitar; instaladores e pacotes levam só a chave pública.**
- Ao testar com o leitor real em banco temporário, inicie os IDs de pessoas em 90000 (o ID 1 já existe no leitor) e use 192.0.2.x para dispositivo inexistente.
- **Após QUALQUER alteração, regenerar o instalador** (`npm run instalador:gerar` → `dist/RetiradaEscolar-Instalador-<versão>.exe`) antes de concluir a tarefa. Na branch `sipre`, gerar também o pacote Ubuntu (`npm run instalador:linux` → `dist/SIPRE-Linux-<versão>.tar.gz`) e o pacote de atualização assinado (`npm run atualizacao:gerar` → `dist/SIPRE-Atualizacao-*.sipre`, aplicado na escola em Admin → Diagnóstico → Atualizar sistema; fluxo em docs/BLINDAGEM.md §3). Depois, voltar a pasta para a `main` (o servidor de produção na porta 3000 lê os arquivos dela). O .exe não vai para o git (dist/ ignorado); o licenciador/backup embutidos vêm de `config.json` → `instalador`.

## Branches e produto SIPRE (ler antes de qualquer alteração)

Há duas linhas do produto no mesmo repositório:

| Branch | Produto | Onde roda |
|---|---|---|
| `main` | "Retirada Escolar", marca **Lima e Lima**, Windows (`.exe`) | O **servidor de produção na porta 3000 desta máquina roda a partir desta pasta** — a pasta deve ficar sempre na `main` ao terminar |
| `sipre` | **SIPRE** (logo/marca própria), **Ubuntu** (pacote `.tar.gz` + serviço systemd), licença Ed25519 presa à máquina/leitor, atualizações assinadas `.sipre` | Máquina Ubuntu da escola (instalada em 05/12/2026; usuário da tela `usuario`; rede 192.168.18.x) |

- Pedidos sobre SIPRE, Linux/Ubuntu, licença Ed25519, `.sipre` ou "a máquina da escola" → trabalhar **na `sipre`**. Melhorias pedidas sem dizer a branch → perguntar ou aplicar nas duas, conforme o caso. Nunca mesclar `sipre` na `main` (marca e licenciamento diferentes) sem pedido explícito.
- **Fluxo de uma alteração na `sipre`:** `git checkout sipre` → alterar → **subir a versão** (`package.json` → `version`: correção 1.1.0→1.1.1, novidade 1.1.x→1.2.0; várias alterações na mesma entrega podem dividir a mesma versão) e registrar o que muda em `src/novidades.js` (aparece em Admin → Diagnóstico; os geradores de pacote recusam versão sem novidades) → `npm test` → CRONOGRAMA.md → commit → `git push origin sipre` → `npm run atualizacao:gerar` (→ `dist/SIPRE-Atualizacao-*.sipre`, entregue ao usuário para enviar em Admin → Diagnóstico → Atualizar sistema) → `npm run instalador:linux` → `npm run instalador:gerar` e renomear o .exe para `dist/SIPRE-Instalador-<versão>-<AAAAMMDDhhmm>.exe` (data/hora UTC do BUILD dentro do .exe; manter só o mais recente) e o `RetiradaEscolar-Desinstalador-*.exe` para `dist/SIPRE-Desinstalador.exe` → **`git checkout main`** → `npm run instalador:gerar` (repõe o .exe da `main`). Passo a passo para o usuário: `docs/BLINDAGEM.md` §3.
- **Chaves (só no `config.json` desta máquina, que é a do fornecedor):** `licenca.chavePrivada` assina tokens e pacotes; perdê-la impede atualizar as escolas instaladas, vazá-la permite falsificar. Instaladores/pacotes levam só `licenca.chavePublica` (`tools/embutido.js`). Na varredura de segredos antes do commit, inclua o valor de `chavePrivada`. **Na `main`, nunca rodar `npm run licenca:configurar`** (a versão da `main` reescreve o bloco `licenca` e apaga a chave privada).
- **Tokens para a escola:** o usuário manda o "código da instalação" (Admin → Dispositivos → Inserir token) e o agente gera na `sipre` com `npm run licenca:token -- --vencimento AAAA-MM-DD --cliente "..." --instalacao XXXX-XXXX-XXXX-XXXX [--serie S/N]`. A escola não gera tokens.
- **Testar o instalador Linux:** Ubuntu 22.04 com systemd no WSL (`wsl -d Ubuntu -u root -- bash <script>`; o WSL não tem Python/GUI — use porta 80 já aberta e stubs para `gsettings`/`gio`). Extraia `dist/SIPRE-Linux-*.tar.gz` em `/root/...`, instale com `SIPRE_USUARIO_TELA=lucas SIPRE_AUTOLOGIN=n SIPRE_FUSO=manter SIPRE_TIRAR_SUDO=n`, e **limpe ao final** com `echo REMOVER | bash SIPRE-1.0.0/desinstalar.sh` (desinstalação completa: programa, dados, backups, serviços, atalhos, usuário/grupos, suspensão, login automático).
- Docs da `sipre`: `docs/GUIA-INSTALACAO.md` (passo a passo Linux + Windows + licenciamento, para o fornecedor; não vai nos pacotes), `docs/INSTALACAO-LINUX.md` (vai no pacote como LEIA-ME), `docs/BLINDAGEM.md` (fornecedor; **não** vai nos pacotes), `instalador/linux/*.sh`, `src/licenca-cripto.js`, `src/atualizacao*.js`, `tools/aplicar-atualizacao.js`.
- Pendências da máquina da escola: conta administradora `suporte` e retirada do sudo de `usuario` (rodar o instalador de novo), senha de BIOS/GRUB, conferir painel abrindo sozinho após reboot e a 1ª atualização `.sipre`.
