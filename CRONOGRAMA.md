# Cronograma de Desenvolvimento — Painel de Retirada Escolar

> **Objetivo:** quando o responsável passa o rosto no leitor facial Intelbras **SS 3531 MF Lite** e é aprovado,
> a aplicação exibe a foto do responsável e a(s) criança(s) que ele vai buscar, com foto e sala/turma.
> Deve funcionar **offline** (rede local, sem internet).

**Legenda:** ✅ concluído · 🔄 em andamento · ⏳ pendente · 🧪 aguardando teste em campo

**Última atualização:** 28/11/2026

---

## Visão geral

| Fase | Entrega | Período previsto | Status |
|---|---|---|---|
| 0 | Análise da documentação Intelbras e arquitetura | 28/11 | ✅ |
| 1 | Fundação (servidor local, banco SQLite, configuração) | 28/11 | ✅ |
| 2 | Integração com o leitor (Digest, eventos em tempo real, cadastro de faces) | 28/11 – 02/12 | ✅ |
| 3 | Administração (turmas, alunos, responsáveis, vínculos, fotos) | 28/11 – 03/12 | ✅ (MVP) |
| 4 | Painel de exibição (TV da portaria) — fila com check manual | 28/11 – 03/12 | ✅ (MVP) |
| 5 | Resiliência offline (recuperação de eventos, fila de sincronização) | 28/11 – 05/12 | 🔄 |
| 6 | Testes em campo com o equipamento real | 01/12 – 05/12 | 🔄 |
| 7 | Segurança, LGPD, backup e instalação como serviço Windows | 08/12 – 12/12 | ⏳ |
| 8 | Piloto na escola e ajustes | 15/12 – 19/12 | ⏳ |

---

## Detalhamento

### Fase 0 — Análise e arquitetura ✅
- [x] Leitura da documentação da API (31 PDFs do Portal de Integração Intelbras)
- [x] Escolha do mecanismo de eventos: `eventManager.cgi?action=attach` (stream)
  - O leitor continua decidindo o acesso sozinho (modo StandAlone) → a portaria funciona mesmo com o PC desligado
  - O "Servidor de Envio de Eventos 2.0" exige firmware ≥ 20250625; o equipamento está no **build 2025-06-18**
- [x] Arquitetura: Node.js 22 sem dependências externas + SQLite embutido + páginas web locais (sem CDN)

### Fase 1 — Fundação ✅
- [x] Estrutura do projeto, `config.json` (fora do git), banco SQLite (`data/escola.db`)
- [x] Servidor HTTP com API REST, arquivos estáticos e Server-Sent Events
- [x] Testes automatizados dos parsers e da autenticação Digest (`npm test`)

### Fase 2 — Integração com o leitor ✅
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

### Fase 3 — Administração ✅ (MVP)
- [x] Login da área administrativa
- [x] CRUD de turmas/salas (com período)
- [x] CRUD de alunos com foto
- [x] CRUD de responsáveis com foto, parentesco, documento, telefone
- [x] Vínculo responsável ↔ vários alunos
- [x] Foto por arquivo ou webcam, recortada 3:4 e comprimida < 100KB (limite do leitor)
- [x] Status de sincronização com o leitor por responsável (pendente/ok/erro) + botão reenviar
- [x] Botão "Testar" para simular o reconhecimento no painel
- [x] Histórico de acessos
- [ ] ⏳ Importação em lote (planilha CSV de alunos/responsáveis)

### Fase 4 — Painel ✅ (MVP)
- [x] Tela cheia para TV, atualização instantânea (SSE com reconexão automática)
- [x] **Fila de retirada**: cada rosto conhecido gera um item (sem duplicar se passar de novo), em ordem de chegada
- [x] Item: foto + nome + parentesco do responsável, fotos e turma de cada criança, horário de chegada e tempo de espera (verde/amarelo/vermelho)
- [x] **Check manual "✓ Entregue"** na própria TV (toque/mouse) + **observação opcional**
- [x] Lista "Entregues hoje" com opção de desfazer
- [x] Fila persistente (sobrevive a reinício do servidor/TV) e zerada a cada dia
- [x] Histórico de retiradas por data no admin (chegada, entrega, observação)
- [x] Aviso sonoro, indicador de conexão do servidor e do leitor
- [ ] ⏳ Modo "por turma" (painel filtrado para exibir em cada sala de aula)

### Fase 5 — Resiliência offline 🔄
- [x] Tudo roda na rede local: sem internet, sem CDN
- [x] Fila de sincronização: cadastros feitos com o leitor offline são enviados quando ele volta
- [x] Exclusões também entram na fila (só apagam do banco após remover do leitor)
- [x] Recuperação de eventos perdidos via `recordFinder` (`AccessControlCardRec`) ao reconectar
- [x] Validar leitura com eventos reais — **validado** (registros feitos com o servidor desligado entraram ao religar)
- [ ] ⏳ Painel com cache local (Service Worker) para abrir mesmo se o servidor reiniciar

### Fase 6 — Testes em campo 🔄
- [x] Conectividade e autenticação com o leitor em 192.168.1.201
- [x] Primeiro responsável real cadastrado e reconhecido → fila do painel
- [ ] Cadastrar mais responsáveis/alunos e validar com várias pessoas
- [ ] Teste de queda de rede (cabo desconectado) e de servidor desligado
- [ ] Medir tempo entre reconhecimento e exibição no painel (meta: < 1s)

### Fase 7 — Segurança, LGPD e implantação ⏳
- [ ] Trocar senha padrão da administração e proteger fotos de alunos (acesso só na rede da escola)
- [ ] Termo de consentimento (dados biométricos e fotos de menores — LGPD art. 11 e 14)
- [ ] Rotina de backup do banco e das fotos
- [ ] Instalar como serviço do Windows (inicia junto com o PC)
- [ ] IP fixo para leitor e servidor; documentação de instalação

### Fase 8 — Piloto ⏳
- [ ] Cadastro das turmas e famílias de uma turma piloto
- [ ] Acompanhamento de uma semana de saídas
- [ ] Ajustes de usabilidade

---

## Registro de andamento

| Data | Atualização |
|---|---|
| 28/11/2026 (2) | Painel reformulado como **fila de retirada** com check manual na TV e observação opcional. Descoberto que o firmware não envia reconhecimentos pelo stream attach → leitura dos registros a cada 1,5s. Validado com reconhecimento facial real. |
| 28/11/2026 | Análise da documentação; arquitetura definida; MVP implementado (servidor, banco, admin, painel, integração). Validado no leitor real: Digest, info do equipamento, ajuste do relógio, stream de eventos, cadastro e remoção de usuário. Pendente: teste com rosto real. |
