# Cronograma de Desenvolvimento — Painel de Retirada Escolar

> **Objetivo:** quando o responsável passa o rosto no leitor facial Intelbras **SS 3531 MF Lite** e é aprovado,
> a aplicação exibe a foto do responsável e a(s) criança(s) que ele vai buscar, com foto e sala/turma.
> Deve funcionar **offline** (rede local, sem internet).

**Status:** Concluído · Em andamento · Pendente · Teste em campo (aguardando validação com o equipamento)

**Última atualização:** 28/11/2026

---

## Visão geral

| Fase | Entrega | Período previsto | Status |
|---|---|---|---|
| 0 | Análise da documentação Intelbras e arquitetura | 28/11 | Concluído |
| 1 | Fundação (servidor local, banco SQLite, configuração) | 28/11 | Concluído |
| 2 | Integração com o leitor (Digest, eventos em tempo real, cadastro de faces) | 28/11 – 02/12 | Concluído |
| 3 | Administração (turmas, alunos, responsáveis, vínculos, fotos) | 28/11 – 03/12 | Concluído (MVP) |
| 4 | Painel de exibição (TV da portaria) — fila com check manual | 28/11 – 03/12 | Concluído (MVP) |
| 4b | Identidade visual configurável (tema, logo, cores, tela de login) | 28/11 | Concluído |
| 4c | Usuários, perfis de acesso e rastreio de quem confirmou a entrega | 28/11 | Concluído |
| 4d | Dispositivos licenciados (token), vários leitores | 28/11 | Concluído |
| 4e | Funcionários, inativação e acesso por dispositivo | 28/11 | Concluído (validar negação em campo) |
| 4f | Backup criptografado agendado e importação pelo licenciador | 28/11 | Concluído |
| 5 | Resiliência offline (recuperação de eventos, fila de sincronização) | 28/11 – 05/12 | Em andamento |
| 6 | Testes em campo com o equipamento real | 01/12 – 05/12 | Em andamento |
| 7 | Segurança, LGPD, backup e instalação como serviço Windows | 08/12 – 12/12 | Pendente |
| 8 | Piloto na escola e ajustes | 15/12 – 19/12 | Pendente |

---

## Detalhamento

### Fase 0 — Análise e arquitetura — concluída
- [x] Leitura da documentação da API (31 PDFs do Portal de Integração Intelbras)
- [x] Escolha do mecanismo de eventos: `eventManager.cgi?action=attach` (stream)
  - O leitor continua decidindo o acesso sozinho (modo StandAlone) → a portaria funciona mesmo com o PC desligado
  - O "Servidor de Envio de Eventos 2.0" exige firmware ≥ 20250625; o equipamento está no **build 2025-06-18**
- [x] Arquitetura: Node.js 22 sem dependências externas + SQLite embutido + páginas web locais (sem CDN)

### Fase 1 — Fundação — concluída
- [x] Estrutura do projeto, `config.json` (fora do git), banco SQLite (`data/escola.db`)
- [x] Servidor HTTP com API REST, arquivos estáticos e Server-Sent Events
- [x] Testes automatizados dos parsers e da autenticação Digest (`npm test`)

### Fase 2 — Integração com o leitor — concluída
- [x] Cliente HTTP Digest (RFC 2617) — **validado no equipamento**
- [x] Leitura de modelo, firmware e hora — **validado** (SS 3531 MF Lite, fw 3.002 build 2025-06-18)
- [x] Acerto automático do relógio do leitor ao conectar — **validado** (estava em 01/01/2000)
- [x] Stream de eventos em tempo real com heartbeat, watchdog e reconexão — **validado** (conexão/heartbeat)
- [x] Cadastro/atualização de usuário (`AccessUser insertMulti/updateMulti`) — **validado**
- [x] Remoção de usuário e face (`removeMulti`) — **validado**
- [x] Envio de face (`AccessFace insertMulti/updateMulti`) — rejeição de foto inválida validada
- [x] Cadastro de face com foto real de uma pessoa — **validado** (aceita pelo leitor)
- [x] Reconhecimento facial real chegando à fila do painel — **validado**
  - Descoberta: este firmware **não envia AccessControl pelo attach** (só heartbeat)
  - Solução: leitura dos registros (`recordFinder`) a cada 1,5s como fonte principal; attach mantido como canal complementar
- [x] Receptor alternativo "push" (`/notification`) para firmware compatível com Servidor de Envio de Eventos

### Fase 3 — Administração — concluída (MVP)
- [x] Login da área administrativa
- [x] CRUD de turmas/salas (com período)
- [x] CRUD de alunos com foto
- [x] CRUD de responsáveis com foto, parentesco, documento, telefone
- [x] Vínculo responsável ↔ vários alunos
- [x] Foto por arquivo ou webcam, recortada 3:4 e comprimida < 100KB (limite do leitor)
- [x] Status de sincronização com o leitor por responsável (pendente/ok/erro) + botão reenviar
- [x] Botão "Testar" para simular o reconhecimento no painel
- [x] Histórico de acessos
- [x] Busca instantânea em Responsáveis, Alunos (com filtro por turma) e Turmas
- [x] Busca de alunos ao vincular no cadastro do responsável (selecionados aparecem primeiro, com contador)
- [ ] Importação em lote (planilha CSV de alunos/responsáveis)

### Fase 4 — Painel — concluída (MVP)
- [x] Tela cheia para TV, atualização instantânea (SSE com reconexão automática)
- [x] **Fila de retirada**: cada rosto conhecido gera um item (sem duplicar se passar de novo), em ordem de chegada
- [x] Item: foto + nome + parentesco do responsável, fotos e turma de cada criança, horário de chegada e tempo de espera (verde/amarelo/vermelho)
- [x] **Check manual "Entregue"** na própria TV (toque/mouse) + **observação opcional**
- [x] Lista "Entregues hoje" com opção de desfazer
- [x] Fila persistente (sobrevive a reinício do servidor/TV) e zerada a cada dia
- [x] Histórico de retiradas no admin (chegada, entrega, observação)
- [x] Filtros de período (de/até + atalhos Hoje, 7 dias, Este mês), busca, situação e resultado
- [x] Resumo do período: total, entregues, aguardando, espera média
- [x] Exportação Excel (.xlsx nativo, com autofiltro e cabeçalho fixo — validado no Microsoft Excel)
- [x] Exportação PDF (relatório A4 com logo, via "Salvar como PDF" do navegador)
- [x] Aviso sonoro, indicador de conexão do servidor e do leitor
- [ ] Modo "por turma" (painel filtrado para exibir em cada sala de aula)

### Fase 4b — Identidade visual — concluída
- [x] Tema base inspirado no design da Intercom (getdesign.md/intercom): canvas creme, tinta grafite, cartões brancos com borda fina, sem sombras
- [x] Tokens em `public/tema.css` (cores, tipografia, espaçamento base 8, raios)
- [x] Fonte Inter/Segoe UI (Saans é proprietária; sem CDN para funcionar offline)
- [x] Emojis removidos das telas e da documentação; ícones SVG em traço (`public/icones.js`)
- [x] Aba "Identidade visual" no admin: nome da escola, logo, cor primária e de destaque, com prévia ao vivo
- [x] Recomendações de logo na tela (SVG/PNG transparente, 4:1, mín. 400 × 100 px, até 500 KB)
- [x] Contraste automático do texto sobre as cores escolhidas; painéis abertos atualizam na hora
- [x] Padrões também configuráveis em `config.json` → `identidade`
- [x] Tela de login personalizável: logo própria, título, mensagem, cor e imagem de fundo (com recomendações de dimensões)
- [x] **Limite de 100 KB para toda imagem enviada** (fotos, logos, fundo): validado no servidor; o admin comprime/reduz automaticamente antes de enviar

### Fase 4c — Usuários e perfis de acesso — concluída
- [x] Login por usuário e senha no admin e no painel da TV (sessão por cookie HttpOnly, 30 dias deslizantes)
- [x] Senhas com hash scrypt; logins sem diferenciar maiúsculas
- [x] Perfis com permissões: ver fila, confirmar entrega, cadastros, histórico, leitor, identidade, usuários
- [x] Perfis padrão: Administrador, Secretaria, Portaria (editáveis); criação de novos perfis
- [x] Usuário inicial `admin` com a senha de `config.json` → `admin.senha`
- [x] "Minha conta": troca da própria senha
- [x] Abas e botões aparecem conforme as permissões; API bloqueia o que o perfil não pode (401/403)
- [x] **Quem confirmou a entrega** fica gravado e aparece no painel, no histórico e nas exportações
- [x] Proteções: não exclui o próprio usuário, não remove o último administrador, não exclui perfil em uso
- [x] Desativar usuário ou trocar a senha derruba as sessões abertas
- [x] Fotos de alunos/responsáveis só são servidas a usuários logados (LGPD)
- [x] 33 verificações automatizadas de permissão executadas com sucesso

### Fase 4d — Dispositivos licenciados — concluída
- [x] Acesso do licenciador `lucasfbraun` (oculto, não editável pela escola) em `/licenciador`
- [x] Geração de tokens com quantidade, vencimento (atalhos +6 meses/+1/+2 anos) e cliente; histórico dos gerados
- [x] Token assinado (HMAC-SHA256), funciona em qualquer instalação com a mesma chave; 1 token = 1 licença = 1 dispositivo; uso único
- [x] Licenciador com acesso total: todas as permissões da escola + geração de tokens (atalhos entre Admin e Licenciamento)
- [x] Chave de assinatura e acesso do licenciador fora do código (`config.json` → `licenca`, via `npm run licenca:configurar`)
- [x] Admin → Dispositivos: licenças liberadas, em uso, disponíveis e próximo vencimento; inserir/remover tokens
- [x] Cadastro de dispositivo: nome, local, modelo (só os 10 homologados da documentação), IP, porta, usuário, senha
- [x] "Testar conexão": confere login e lê modelo, número de série e firmware; avisa modelo divergente
- [x] Busca de dispositivos (nome, local, modelo, IP, nº de série) e filtro por situação
- [x] Excluir dispositivo libera a licença; licença vencida desativa o dispositivo; "Renovar licença" com token novo
- [x] Vários leitores ao mesmo tempo: cada pessoa é enviada a todos os leitores com acesso; reconhecimentos de qualquer leitor entram na mesma fila (com o nome do leitor)
- [x] Leitor deixa de ser configurado no `config.json` (agora é cadastrado e licenciado no admin)
- [x] 34 verificações automatizadas com o leitor real

### Fase 4e — Funcionários, inativação e acesso por dispositivo — concluída
- [x] Cadastro de funcionários (nome, cargo, documento, telefone, foto); vão para os leitores, mas **não entram na fila**
- [x] Inativar/ativar responsáveis e funcionários: a pessoa continua no leitor com validade vencida (o leitor nega o acesso); reativar não reenvia a foto
- [x] Dispositivos com acesso por pessoa: "Todos" (inclui futuros) ou seleção; nos demais a pessoa é removida
- [x] Relatórios: coluna e filtro por **leitor**; acessos com coluna e filtro por **tipo** (responsáveis, funcionários, ambos, não identificados); Excel/PDF com os filtros aplicados
- [ ] Teste de campo: confirmar que pessoa inativa é negada pelo leitor ao passar o rosto

### Fase 4f — Backup — concluída
- [x] Aba Backup no admin: backup automático diário, semanal ou a cada N horas; pasta de destino nesta máquina (com navegador de pastas e verificação de escrita); quantidade a manter
- [x] "Fazer backup agora", lista dos backups da pasta e download
- [x] Conteúdo: banco (cópia consistente com `VACUUM INTO`), fotos, logos, fotos de eventos e identidade
- [x] Criptografia AES-256-GCM; chave protegida por RSA cuja chave privada só abre com a senha de backup
  - o servidor faz backups automáticos **sem guardar a senha**; o arquivo é ilegível e à prova de adulteração
  - chaves geradas por `npm run backup:configurar -- <senha>` e guardadas no `config.json` (fora do git)
- [x] Licenciador: importar banco (arquivo enviado ou backup da pasta) somente com a senha de descriptografia
- [x] Antes de importar, backup de segurança automático do estado atual; após importar, todas as sessões são encerradas
- [x] Permissão nova "Backup" (perfis administradores recebem automaticamente)
- [x] 26 verificações automatizadas (senha errada, arquivo adulterado, restauração de dados e fotos, retenção, permissões)
- [x] Mensagens de recusa de foto traduzidas a partir da tabela de códigos da Intelbras e exibidas na lista

### Fase 5 — Resiliência offline — em andamento
- [x] Tudo roda na rede local: sem internet, sem CDN
- [x] Fila de sincronização: cadastros feitos com o leitor offline são enviados quando ele volta
- [x] Exclusões também entram na fila (só apagam do banco após remover do leitor)
- [x] Recuperação de eventos perdidos via `recordFinder` (`AccessControlCardRec`) ao reconectar
- [x] Validar leitura com eventos reais — **validado** (registros feitos com o servidor desligado entraram ao religar)
- [ ] Painel com cache local (Service Worker) para abrir mesmo se o servidor reiniciar

### Fase 6 — Testes em campo — em andamento
- [x] Conectividade e autenticação com o leitor em 192.168.1.201
- [x] Primeiro responsável real cadastrado e reconhecido → fila do painel
- [ ] Cadastrar mais responsáveis/alunos e validar com várias pessoas
- [ ] Teste de queda de rede (cabo desconectado) e de servidor desligado
- [ ] Medir tempo entre reconhecimento e exibição no painel (meta: < 1s)

### Fase 7 — Segurança, LGPD e implantação — pendente
- [x] Login por usuário/perfil e fotos protegidas por sessão (Fase 4c)
- [ ] Forçar troca da senha inicial do admin no primeiro acesso
- [ ] Termo de consentimento (dados biométricos e fotos de menores — LGPD art. 11 e 14)
- [x] Rotina de backup do banco e das fotos (Fase 4f)
- [ ] Instalar como serviço do Windows (inicia junto com o PC)
- [ ] IP fixo para leitor e servidor; documentação de instalação

### Fase 8 — Piloto — pendente
- [ ] Cadastro das turmas e famílias de uma turma piloto
- [ ] Acompanhamento de uma semana de saídas
- [ ] Ajustes de usabilidade

---

## Registro de andamento

| Data | Atualização |
|---|---|
| 28/11/2026 (8) | Busca e filtro por situação em Dispositivos; abas do admin em linha própria (a aba Backup ficava escondida na rolagem). |
| 28/11/2026 (7) | Licenciador com acesso total; backup criptografado com agendamento e pasta configurável; importação de banco pelo licenciador com senha; mensagens de recusa de foto detalhadas. |
| 28/11/2026 (6) | Dispositivos licenciados por token (acesso do licenciador), vários leitores, funcionários, inativação no leitor, acesso por dispositivo, filtros por leitor e tipo nos relatórios. Leitor real migrado para o cadastro de dispositivos (licença até 28/11/2027). |
| 28/11/2026 (5) | Usuários e perfis de acesso com login no admin e no painel; registro de quem confirmou cada entrega; tela de login personalizável. Próximo: cadastro de dispositivos licenciado. |
| 28/11/2026 (4) | Buscas em Alunos, Turmas, Responsáveis e no vínculo de alunos; Histórico com filtros de período e exportação Excel/PDF. |
| 28/11/2026 (3) | Identidade visual configurável (tema Intercom, logo, cores) e remoção dos emojis. Correções: formulário de login ficava visível após entrar; foto do aluno era descartada sem aviso quando o arquivo não podia ser lido (ex.: HEIC) — agora mostra erro e aceita só JPG/PNG/WEBP. |
| 28/11/2026 (2) | Painel reformulado como **fila de retirada** com check manual na TV e observação opcional. Descoberto que o firmware não envia reconhecimentos pelo stream attach → leitura dos registros a cada 1,5s. Validado com reconhecimento facial real. |
| 28/11/2026 | Análise da documentação; arquitetura definida; MVP implementado (servidor, banco, admin, painel, integração). Validado no leitor real: Digest, info do equipamento, ajuste do relógio, stream de eventos, cadastro e remoção de usuário. Pendente: teste com rosto real. |
