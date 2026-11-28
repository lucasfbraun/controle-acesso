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
- **Administração:** `http://localhost:3000/admin`
- **Primeiro acesso:** usuário `admin` com a senha de `config.json` → `admin.senha` (troque em "Minha conta")

## Fluxo de uso
1. **Turmas** → cadastre as salas
2. **Alunos** → nome, turma e foto
3. **Responsáveis** → foto do rosto (arquivo ou webcam), parentesco e alunos que pode retirar.
   Ao salvar, o responsável é enviado automaticamente ao leitor (coluna "Leitor" mostra o status)
4. O responsável passa o rosto no leitor → entra na fila do painel (se passar de novo, não duplica)
5. Na TV, ao entregar a criança: escreva uma observação se quiser e toque em **Entregue**. Entregas por engano podem ser desfeitas na lista "Entregues hoje"
6. **Histórico** no admin: retiradas e acessos por período (de/até, Hoje, 7 dias, Este mês), com busca, resumo e exportação para **Excel** (.xlsx) e **PDF** (relatório pronto para "Salvar como PDF")

Para testar sem o leitor: botão **Testar** (ícone de play) na lista de responsáveis, ou `npm run simular -- <id>`.

## Usuários e perfis de acesso
Aba **Usuários** do admin. Cada usuário tem um perfil, e o perfil define as permissões:

| Permissão | Libera |
|---|---|
| Ver fila | Painel da TV |
| Confirmar entrega | Botão Entregue, observação e desfazer |
| Cadastros | Responsáveis, alunos e turmas |
| Histórico | Histórico e exportações |
| Leitor | Ações do leitor facial |
| Identidade | Identidade visual |
| Usuários | Usuários e perfis |

Perfis padrão: **Administrador** (tudo), **Secretaria** (cadastros, histórico e painel) e **Portaria** (ver fila e confirmar entrega). A TV também exige login, e cada entrega registra **quem confirmou**.

## Identidade visual
Na aba **Identidade visual** do admin: nome da escola, logo e cores (primária: botões e etiqueta da turma; destaque: contador e chegada nova). Os painéis abertos atualizam na hora.

**Logo recomendada:** SVG ou PNG com fundo transparente, horizontal ~4:1 (ex.: 800 × 200 px), mínimo 400 × 100 px, até 100 KB, legível sobre fundo claro. Exibida com 48 px de altura no painel e 36 px no admin.

**Tela de login:** logo própria (SVG/PNG transparente, exibida com até 72 px de altura), título, mensagem, cor de fundo e imagem de fundo (JPG/WEBP 1920 × 1080).

**Limite de imagens:** nenhuma imagem enviada pode passar de **100 KB** (fotos de alunos e responsáveis, logos e fundo). O servidor recusa arquivos maiores; o admin comprime ou reduz automaticamente antes de enviar (SVG acima de 100 KB precisa ser otimizado).

O tema base segue o design da Intercom (getdesign.md/intercom) e fica em `public/tema.css`.

## Configuração (`config.json`)
| Chave | Descrição |
|---|---|
| `leitor.ip/usuario/senha` | Acesso ao leitor (mesmo login da interface web) |
| `leitor.modoEventos` | `attach` (padrão, recomendado) ou `push` (Servidor de Envio de Eventos, firmware ≥ 20250625) |
| `leitor.intervaloConsultaMs` | Intervalo de leitura dos acessos no leitor (padrão 1500 ms) |
| `painel.janelaFilaMinutos` | Acessos mais antigos que isso (ex.: lidos após queda) vão só para o histórico, sem entrar na fila |
| `admin.senha` | Senha inicial do usuário `admin` (usada só na primeira execução) |
| `sessaoDias` | Duração da sessão de login (padrão 30 dias, renovada com o uso) |
| `identidade.nomeEscola/corPrimaria/corDestaque` | Padrões da identidade (o que for salvo pelo admin tem prioridade) |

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
public/tema.css       tokens do tema (cores, tipografia, espaçamento)
public/icones.js      ícones SVG e aplicação da marca
src/identidade.js     identidade visual configurável
src/relatorios.js     consultas do histórico e exportação
src/auth.js           usuários, perfis, permissões e sessões
src/xlsx.js           gerador de planilhas .xlsx (sem dependências)
tools/simulador.js    simula um reconhecimento
docs/intelbras/       documentação oficial (PDF)
```

## Dados e privacidade
Fotos e banco ficam em `data/` (fora do git). Contém **dados biométricos e fotos de menores** — ver Fase 7 do cronograma (LGPD, backup).
