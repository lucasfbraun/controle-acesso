# Cronograma de Desenvolvimento — Painel de Retirada Escolar

> **Objetivo:** quando o responsável passa o rosto no leitor facial Intelbras e é aprovado,
> a aplicação coloca na fila da portaria a foto do responsável e da(s) criança(s) que ele vai buscar,
> com foto e sala/turma. Deve funcionar **offline** (rede local, sem internet).

**Status:** Concluído · Em andamento · Pendente · Teste em campo (depende de validação com o equipamento e pessoas reais)

**Última atualização:** 28/11/2026

---

## Visão geral

| Fase | Entrega | Período | Status |
|---|---|---|---|
| 0 | Análise da documentação Intelbras e arquitetura | 28/11 | Concluído |
| 1 | Fundação (servidor local, banco SQLite, configuração) | 28/11 | Concluído |
| 2 | Integração com o leitor (Digest, eventos, cadastro de faces) | 28/11 | Concluído |
| 3 | Administração (turmas, alunos, responsáveis, vínculos, fotos, buscas) | 28/11 | Concluído |
| 4 | Painel da portaria: fila com check manual, histórico e relatórios (Excel/PDF) | 28/11 | Concluído |
| 4b | Identidade visual configurável (tema, logo, cores, tela de login) | 28/11 | Concluído |
| 4c | Usuários, perfis de acesso e registro de quem confirmou a entrega | 28/11 | Concluído |
| 4d | Dispositivos licenciados (token), vários leitores, licenciador | 28/11 | Concluído |
| 4e | Funcionários, inativação e acesso por dispositivo | 28/11 | Concluído (falta validar em campo) |
| 4f | Backup criptografado agendado e importação pelo licenciador | 28/11 | Concluído |
| 5 | Resiliência offline | 28/11 | Concluído (Service Worker opcional) |
| 6 | Validação em campo com o equipamento real | 30/11 – 03/12 | Em andamento |
| 7 | Implantação: serviço Windows, senha inicial, guia de instalação, testes automatizados | 01/12 – 05/12 | Pendente |
| 8 | LGPD e segurança (termo, retenção de dados, cifrar senhas dos leitores, HTTPS) | 03/12 – 10/12 | Pendente |
| 9 | Piloto na escola (uma turma, uma semana) e ajustes | 08/12 – 19/12 | Pendente |

---

## O que falta para finalizar

Em ordem de prioridade. Os itens marcados como **(você)** dependem de testes com o equipamento e pessoas reais.

### Obrigatório para entrar em produção
| # | Pendência | Quem | Previsão |
|---|---|---|---|
| 1 | Confirmar que pessoa **inativa** é negada pelo leitor ao passar o rosto | você | 30/11 |
| 2 | Testar com várias pessoas: responsáveis com 2+ filhos, funcionário (não entra na fila), rosto desconhecido | você | 30/11 – 01/12 |
| 3 | Teste de queda: cabo do leitor desconectado e servidor desligado durante reconhecimentos (eventos devem entrar ao voltar, se recentes) | você + dev | 01/12 |
| 4 | Medir o tempo entre o reconhecimento e o item aparecer na TV (meta: até ~2 s, consulta a cada 1,5 s) | você | 01/12 |
| 5 | **Forçar troca da senha inicial do admin** no primeiro acesso (o servidor atual ainda usa a senha padrão) | dev | 01/12 |
| 6 | **Instalar como serviço do Windows**: iniciar com o PC e reiniciar sozinho se cair | dev | 02/12 |
| 7 | **Guia de instalação**: Node.js, `config.json`, `licenca:configurar`, `backup:configurar`, IP fixo do PC e do leitor, liberar a porta 3000 no firewall, abrir o painel em tela cheia na TV | dev | 03/12 |
| 8 | Ativar o **backup automático** apontando para disco externo ou pasta sincronizada; testar uma restauração completa pelo licenciador | você | 03/12 |
| 9 | **LGPD**: termo de consentimento dos responsáveis (fotos de menores e biometria — arts. 11 e 14) e definição de quem acessa os dados | escola | antes do piloto |

### Recomendado (qualidade e segurança)
| # | Pendência | Previsão |
|---|---|---|
| 10 | Levar para o repositório os testes de integração usados no desenvolvimento (permissões, licenças, backup, funcionários) — hoje há só 5 testes unitários | 04/12 |
| 11 | Política de retenção: apagar automaticamente históricos de acesso/retirada com mais de X meses (LGPD) | 05/12 |
| 12 | Cifrar no banco as senhas dos leitores (hoje ficam em texto, necessárias para a autenticação Digest) | 05/12 |
| 13 | HTTPS na rede local — a câmera do navegador só funciona em `localhost` ou HTTPS; cadastrar foto por webcam a partir de outro computador não funciona hoje | 08/12 |
| 14 | Ressincronizar o relógio dos leitores periodicamente (hoje só ao conectar) | 04/12 |
| 15 | Limpeza: remover o código do stream `attach` (não é usado) e as chaves antigas `leitor.ip/usuario/senha` do `config.json` | 04/12 |

### Melhorias opcionais (pós-piloto)
- Importação em lote de alunos e responsáveis (planilha CSV)
- Painel filtrado por turma (TV em cada sala)
- Painel com cache local (Service Worker) para abrir mesmo com o servidor reiniciando

---

## Detalhamento do que foi entregue

### Fase 0 — Análise e arquitetura — concluída
- [x] Leitura da documentação da API (31 PDFs do Portal de Integração Intelbras)
- [x] Arquitetura: Node.js 22 sem dependências externas + SQLite embutido + páginas web locais (sem CDN)
- [x] O leitor continua decidindo o acesso sozinho (modo StandAlone): a portaria funciona mesmo com o PC desligado
- [x] O "Servidor de Envio de Eventos 2.0" exige firmware ≥ 20250625; o equipamento está no **build 2025-06-18**

### Fase 1 — Fundação — concluída
- [x] Estrutura do projeto, `config.json` (fora do git), banco SQLite (`data/escola.db`)
- [x] Servidor HTTP com API REST, arquivos estáticos e Server-Sent Events
- [x] Testes automatizados dos parsers, da autenticação Digest e do gerador de Excel (`npm test`)

### Fase 2 — Integração com o leitor — concluída
- [x] Autenticação HTTP Digest — **validado no equipamento**
- [x] Leitura de modelo, firmware, número de série e hora — **validado**
- [x] Acerto automático do relógio do leitor ao conectar — **validado** (estava em 01/01/2000)
- [x] Cadastro, atualização e remoção de usuário e face — **validado**
- [x] Cadastro de face com foto real — **validado**; recusas traduzidas pelos códigos da documentação
- [x] Reconhecimento facial real chegando à fila — **validado**
  - Descoberta: este firmware **não envia reconhecimentos pelo stream attach** (só heartbeat)
  - Solução adotada: leitura dos registros (`recordFinder`) a cada 1,5 s; o stream attach não é mais usado
- [x] Receptor alternativo "push" (`/notification`) para firmwares com Servidor de Envio de Eventos

### Fase 3 — Administração — concluída
- [x] Cadastros de turmas (com período), alunos com foto e responsáveis com foto, parentesco, documento e telefone
- [x] Vínculo responsável ↔ vários alunos, com busca na lista de alunos
- [x] Foto por arquivo ou webcam, recortada 3:4 e comprimida para até 100 KB
- [x] Situação no leitor por pessoa (pendente/ok/erro, com o motivo da recusa) e botão reenviar
- [x] Botão "Testar" para simular o reconhecimento no painel
- [x] Busca instantânea em Responsáveis, Funcionários, Alunos (com filtro por turma), Turmas, Usuários e Dispositivos

### Fase 4 — Painel, histórico e relatórios — concluída
- [x] TV em tela cheia, atualização instantânea (SSE com reconexão automática), aviso sonoro, status do servidor e dos leitores
- [x] **Fila de retirada**: cada responsável reconhecido entra uma vez, em ordem de chegada, com o nome do leitor
- [x] Item: foto, nome e parentesco do responsável; foto e turma de cada criança; horário de chegada e tempo de espera
- [x] **Check manual "Entregue"** na TV + **observação opcional**; lista "Entregues hoje" com desfazer
- [x] Fila persistente (sobrevive a reinício do servidor e da TV) e zerada a cada dia
- [x] Histórico de retiradas e de acessos com período (de/até, Hoje, 7 dias, Este mês), busca, situação, resultado, **leitor** e **tipo de pessoa**
- [x] Resumo do período: total, entregues, aguardando, espera média
- [x] Exportação Excel (.xlsx nativo, validado no Microsoft Excel) e PDF (relatório A4 com logo), respeitando os filtros

### Fase 4b — Identidade visual — concluída
- [x] Tema base inspirado no design da Intercom: canvas creme, tinta grafite, cartões brancos com borda fina, sem sombras
- [x] Tokens em `public/tema.css`; fonte Inter/Segoe UI (sem CDN, para funcionar offline)
- [x] Emojis removidos; ícones SVG em traço
- [x] Nome da escola, logo, cor primária e de destaque, com prévia ao vivo e contraste automático; painéis abertos atualizam na hora
- [x] Tela de login personalizável: logo própria, título, mensagem, cor e imagem de fundo
- [x] **Limite de 100 KB para toda imagem enviada** (fotos, logos, fundo): o servidor recusa; o admin comprime antes de enviar

### Fase 4c — Usuários e perfis de acesso — concluída
- [x] Login por usuário e senha no admin e na TV (cookie HttpOnly, sessão de 30 dias renovada com o uso, senha com scrypt)
- [x] Permissões: ver fila, confirmar entrega, cadastros, histórico, leitor, dispositivos, identidade, usuários, backup
- [x] Perfis padrão editáveis (Administrador, Secretaria, Portaria) e criação de novos perfis
- [x] "Minha conta" (troca de senha); proteções contra remover o último administrador
- [x] **Quem confirmou cada entrega** aparece no painel, no histórico e nas exportações
- [x] Fotos servidas apenas a usuários logados
- [x] 33 verificações automatizadas de permissão

### Fase 4d — Dispositivos licenciados — concluída
- [x] Acesso de licenciador (oculto, não editável pela escola) com acesso total + geração de tokens em `/licenciador`
- [x] Tokens assinados (HMAC-SHA256) com vencimento e cliente; 1 token = 1 licença = 1 dispositivo; uso único
- [x] Chave de assinatura e acesso do licenciador fora do código (`config.json`, via `npm run licenca:configurar`)
- [x] Admin → Dispositivos: licenças liberadas, em uso, disponíveis e próximo vencimento; inserir e remover tokens
- [x] Cadastro com os 10 modelos homologados da documentação; "Testar conexão" lê modelo, nº de série e firmware
- [x] Excluir dispositivo devolve a licença; licença vencida desliga o leitor; "Renovar licença"
- [x] Vários leitores ao mesmo tempo; leitor real migrado para o cadastro (licença até 28/11/2027)
- [x] 34 verificações automatizadas com o leitor real

### Fase 4e — Funcionários, inativação e acesso por dispositivo — concluída
- [x] Funcionários com facial nos leitores, que **não entram na fila**
- [x] Inativar/ativar: a pessoa continua no leitor com validade vencida; reativar não reenvia a foto
- [x] Dispositivos com acesso por pessoa: "Todos" (inclui os futuros) ou seleção
- [ ] Validação em campo da negação (pendência nº 1)

### Fase 4f — Backup — concluída
- [x] Backup automático diário, semanal ou a cada N horas; botão **Executar agora**; pasta local com navegador de pastas; retenção
- [x] Conteúdo: banco, fotos, logos e identidade; criptografia AES-256-GCM com chave protegida por RSA + senha
- [x] O servidor faz backups sem guardar a senha (chaves via `npm run backup:configurar`)
- [x] Licenciador importa o banco somente com a senha; backup de segurança antes de importar
- [x] 26 verificações automatizadas (senha errada, adulteração, restauração, retenção, permissões)

### Fase 5 — Resiliência offline — concluída
- [x] Tudo roda na rede local, sem internet e sem CDN
- [x] Cadastros feitos com o leitor fora do ar são enviados quando ele volta (inclusive exclusões e inativações)
- [x] Reconhecimentos feitos com o servidor desligado entram ao religar (fila só para os dos últimos 10 min) — **validado**
- [x] Leitor lento ou fora do ar não é mais confundido com "conectado"

---

## Registro de andamento

| Data | Atualização |
|---|---|
| 28/11/2026 (9) | Cronograma revisado: corrigidas informações desatualizadas (stream attach não é mais usado, limite de 100 KB nas logos, permissões novas) e criada a lista do que falta para finalizar com prioridades e datas. Botão "Executar agora" no backup. |
| 28/11/2026 (8) | Busca e filtro por situação em Dispositivos; abas do admin em linha própria (a aba Backup ficava escondida na rolagem). |
| 28/11/2026 (7) | Licenciador com acesso total; backup criptografado com agendamento e pasta configurável; importação de banco pelo licenciador com senha; mensagens de recusa de foto detalhadas. |
| 28/11/2026 (6) | Dispositivos licenciados por token, vários leitores, funcionários, inativação no leitor, acesso por dispositivo, filtros por leitor e tipo nos relatórios. Leitor real migrado para o cadastro de dispositivos. |
| 28/11/2026 (5) | Usuários e perfis de acesso com login no admin e no painel; registro de quem confirmou cada entrega; tela de login personalizável. |
| 28/11/2026 (4) | Buscas em Alunos, Turmas, Responsáveis e no vínculo de alunos; Histórico com filtros de período e exportação Excel/PDF. |
| 28/11/2026 (3) | Identidade visual configurável e remoção dos emojis. Correções: login visível após entrar; foto do aluno descartada sem aviso (ex.: HEIC). |
| 28/11/2026 (2) | Painel reformulado como fila de retirada com check manual e observação. Firmware não envia reconhecimentos pelo stream → leitura dos registros a cada 1,5 s. Validado com reconhecimento facial real. |
| 28/11/2026 | Análise da documentação; arquitetura; MVP implementado. Validado no leitor real: Digest, informações do equipamento, ajuste do relógio, cadastro e remoção de usuário. |
