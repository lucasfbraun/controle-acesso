# Painel de Retirada Escolar — Intelbras SS 3531 MF Lite

Quando o responsável é **reconhecido pelo leitor facial**, ele entra na **fila de retirada** da TV da portaria, com a foto dele e das crianças que vai buscar e a **sala/turma** de cada uma. A equipe confirma a entrega com um **check manual** e pode registrar uma **observação opcional**.

- Roda num PC da escola, **na rede local, sem internet** (sem dependências externas nem CDN)
- O leitor continua liberando o acesso sozinho, mesmo com a aplicação desligada
- Cadastros feitos com o leitor fora do ar são enviados quando ele volta; eventos perdidos são recuperados

Andamento do projeto: veja [CRONOGRAMA.md](CRONOGRAMA.md). Notas técnicas da API: [docs/API-INTELBRAS.md](docs/API-INTELBRAS.md).

## Requisitos
- Windows/Linux com **Node.js 22.5+** (não precisa de `npm install`)
- PC e leitor na mesma rede

## Como rodar
```bash
copy config.example.json config.json   # ajuste IP, usuário e senha do leitor e a senha do admin
npm start
```
- **Painel (TV):** `http://<ip-do-pc>:3000/painel.html` — abra em tela cheia (F11) e clique em "Ativar som"
- **Administração:** `http://localhost:3000/admin` — senha definida em `config.json` → `admin.senha`

## Fluxo de uso
1. **Turmas** → cadastre as salas
2. **Alunos** → nome, turma e foto
3. **Responsáveis** → foto do rosto (arquivo ou webcam), parentesco e alunos que pode retirar.
   Ao salvar, o responsável é enviado automaticamente ao leitor (coluna "Leitor" mostra o status)
4. O responsável passa o rosto no leitor → entra na fila do painel (se passar de novo, não duplica)
5. Na TV, ao entregar a criança: escreva uma observação se quiser e toque em **✓ Entregue**. Entregas por engano podem ser desfeitas (↩) na lista "Entregues hoje"
6. **Histórico** no admin mostra as retiradas de cada dia, com horários e observações

Para testar sem o leitor: botão **▶ Testar** na lista de responsáveis, ou `npm run simular -- <id>`.

## Configuração (`config.json`)
| Chave | Descrição |
|---|---|
| `leitor.ip/usuario/senha` | Acesso ao leitor (mesmo login da interface web) |
| `leitor.modoEventos` | `attach` (padrão, recomendado) ou `push` (Servidor de Envio de Eventos, firmware ≥ 20250625) |
| `leitor.intervaloConsultaMs` | Intervalo de leitura dos acessos no leitor (padrão 1500 ms) |
| `painel.janelaFilaMinutos` | Acessos mais antigos que isso (ex.: lidos após queda) vão só para o histórico, sem entrar na fila |
| `admin.senha` | Senha da administração |

## Estrutura
```
src/server.js         servidor HTTP, API REST, SSE
src/intelbras.js      cliente da API do leitor (usuários, faces, eventos, hora)
src/digest.js         autenticação HTTP Digest
src/eventos.js        processamento de acessos e envio ao painel
src/sincronizacao.js  fila de sincronização e recuperação de eventos
src/db.js             banco SQLite (data/escola.db)
public/painel.html    tela da portaria
public/admin.html     administração
tools/simulador.js    simula um reconhecimento
docs/intelbras/       documentação oficial (PDF)
```

## Dados e privacidade
Fotos e banco ficam em `data/` (fora do git). Contém **dados biométricos e fotos de menores** — ver Fase 7 do cronograma (LGPD, backup).
