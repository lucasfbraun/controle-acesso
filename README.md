# Painel de Retirada Escolar — Intelbras SS 3531 MF Lite

Quando o responsável é **reconhecido pelo leitor facial**, ele entra na **fila de retirada** da TV da portaria, com a foto dele e das crianças que vai buscar e a **sala/turma** de cada uma. A equipe confirma a entrega com um **check manual** e pode registrar uma **observação opcional**.

- Roda num PC da escola, **na rede local, sem internet** (sem dependências externas nem CDN)
- O leitor continua liberando o acesso sozinho, mesmo com a aplicação desligada
- Cadastros feitos com o leitor fora do ar são enviados quando ele volta; eventos perdidos são recuperados

Andamento do projeto: veja [CRONOGRAMA.md](CRONOGRAMA.md). Notas técnicas da API: [docs/API-INTELBRAS.md](docs/API-INTELBRAS.md).

## Requisitos
- Windows/Linux com **Node.js 22.5+** (não precisa de `npm install`)
- PC e leitor na mesma rede

**Instalação na escola:** gere o instalador com `npm run instalador:gerar` e leve o único arquivo `dist\RetiradaEscolar-Instalador-<versão>.exe` para a máquina nova (inclui o Node.js; funciona sem internet). Para o .exe já levar o licenciador e as chaves de backup, rode antes `npm run instalador:configurar -- <login> <senha> <chave> <senhaBackup>` (dados só no seu `config.json`; guarde esse .exe como uma senha). O instalador é regenerado a cada alteração do sistema. Alternativa: dê dois cliques em `instalar.bat` (instalação em um passo) ou siga o [guia de instalação](docs/INSTALACAO.md). `iniciar-servidor.bat` / `parar-servidor.bat` controlam o servidor; os atalhos de inicialização e da área de trabalho são criados pelo instalador.

**Instalação no Ubuntu (Linux):** `npm run instalador:linux` gera `dist/SIPRE-Linux-<versão>.tar.gz` (offline, com Node.js). Na máquina: `tar -xzf SIPRE-Linux-<versão>.tar.gz && sudo bash SIPRE-<versão>/instalar.sh` — serviço systemd que sobe ao ligar, um atalho **SIPRE** na Área de Trabalho (administração com o painel de retirada dentro) e o painel abrindo sozinho em tela cheia. Guia: [docs/INSTALACAO-LINUX.md](docs/INSTALACAO-LINUX.md). Passo a passo resumido (Linux e Windows) com licenciamento: [docs/GUIA-INSTALACAO.md](docs/GUIA-INSTALACAO.md).

**Blindagem, licenças e atualizações (fornecedor):** a escola recebe só a **chave pública** Ed25519 — confere tokens e atualizações, não gera. Tokens: `npm run licenca:token -- --vencimento AAAA-MM-DD --instalacao <código> [--serie <S/N>]` (presos à máquina e ao leitor). Melhorias: `npm run atualizacao:gerar` → `.sipre` assinado, enviado em Admin → Diagnóstico → Atualizar sistema (volta sozinho se falhar) — passo a passo em [docs/BLINDAGEM.md §3](docs/BLINDAGEM.md#3-atualizações-mandar-melhorias). Máquina, BIOS, GRUB, Tailscale e contrato: [docs/BLINDAGEM.md](docs/BLINDAGEM.md).

## Como rodar
```bash
copy config.example.json config.json   # ajuste a senha inicial do admin
npm start
```
- **Painel (TV):** botão **Painel de retirada** no topo da administração (abre em tela cheia; **Administração** volta) ou direto em `http://<ip-do-pc>:3000/painel.html`. Clique em "Ativar som" na primeira vez
- **Administração:** `http://localhost:3000/admin`
- **Primeiro acesso:** usuário `admin` com a senha de `config.json` → `admin.senha`; a troca da senha é exigida no primeiro login
- **Esqueceu a senha?** nas telas de login do admin e do painel (aparece quando o e-mail/SMTP está configurado no licenciador): link de uso único por e-mail, válido por 30 minutos, para usuários com e-mail cadastrado
- **Modo escuro:** botão no cabeçalho do painel, do admin e do licenciador alterna Automático (segue o Windows) → Claro → Escuro; a escolha fica guardada em cada navegador

## Fluxo de uso
0. **Dispositivos** → insira o token de licença e cadastre o leitor (nome, modelo homologado, IP, usuário e senha); use **Testar conexão**
1. **Turmas** → cadastre as salas e confira os **Horários de saída e tolerâncias** (Manhã, Tarde, Integral, tolerância de entrada e de saída; uma turma pode ter horário próprio em Editar)
2. **Alunos** → nome, CPF, turma, horários de entrada e saída (obrigatórios) e foto
3. **Responsáveis** → nome, parentesco, CPF e telefone (obrigatórios), foto do rosto (arquivo ou webcam) e alunos que pode retirar. Funcionários: nome, cargo, documento, telefone e jornada obrigatórios.
   Ao salvar, o responsável é enviado automaticamente ao leitor (coluna "Leitor" mostra o status) e a mensagem confirma quantos alunos ficaram vinculados.
   O vínculo também pode ser feito pelo aluno ("Responsáveis que podem retirar"). Qualquer alteração de responsável, aluno ou turma aparece na hora nos painéis abertos
4. O responsável passa o rosto no leitor → entra na fila do painel (se passar de novo, não duplica). O card mostra 1–2 alunos com fotos grandes e 3 ou mais em lista compacta ("Vai retirar · N alunos").
   Um aluno pode ter **vários responsáveis**. Se ele já foi entregue **hoje** e outro responsável (ou o mesmo) passa no leitor, o card aparece **invertido** na paleta SIPRE (preto no tema claro, claro no escuro, borda e faixa no verde da logo) com "já foi retirado(a) hoje por *Nome (parentesco)* às *HH:MM*" e o botão vira **Ciente**; se só parte dos alunos já saiu, o card ganha borda grafite e faixa preta de aviso, e esses alunos ficam riscados com o selo "Retirado" e o atendente entrega só os demais. No dia seguinte o aviso não vale mais; desfazer a entrega remove o aviso na hora
5. Na TV, ao entregar a criança: escreva uma observação se quiser e toque em **Entregue**. Entregas por engano podem ser desfeitas na lista "Entregues hoje"
6. **Histórico** no admin: retiradas e acessos por período (de/até, Hoje, 7 dias, Este mês), com busca, resumo e exportação para **Excel** (.xlsx) e **PDF** (relatório pronto para "Salvar como PDF")
7. **Pontualidade (adiantado / no horário / atrasado):** quando o responsável passa no leitor, o sistema usa o horário do aluno vinculado. Antes do meio entre a entrada e a saída do aluno é **entrega** (compara com a entrada); depois, **retirada** (compara com a saída própria do aluno ou da turma). Aluno sem entrada: toda passagem é retirada. Com horário 07:30 e tolerância 10 min: antes de 07:20 **adiantado**, 07:20–07:40 **no horário**, depois de 07:40 **atrasado** (tolerâncias de entrada e de saída separadas). O painel continua mostrando todas as passagens: o cartão ganha **"Atrasado N min"** (laranja), **"Adiantado N min"** (azul) e o selo **Entrega** / "Veio entregar" de manhã. A situação fica gravada (mudar os horários depois não altera o histórico) e aparece:
   - no **Histórico** → coluna **Horário** (entrega/retirada, previsto e situação), cartões "Atrasados" e "Adiantados" e filtros **Pontualidade** e **Movimento** (Mais filtros), também no Excel e no PDF;
   - na seção **Atrasos de responsáveis** (só retiradas) → retiradas com horário, quantas com atraso, percentual e atraso médio; ranking por responsável e por aluno, com exportação Excel/PDF.
   Uma entrega pendente não impede a retirada da tarde (a fila só não duplica o mesmo movimento) e confirmar a entrega não marca o aluno como "já retirado". Padrão: Manhã 12:00, Tarde 17:30, Integral 18:00, tolerâncias 10 min.

Para testar sem o leitor: botão **Testar** (ícone de play) na lista de responsáveis, ou `npm run simular -- <id>`.

## Diagnóstico e testes
Aba **Diagnóstico** (permissão Diagnóstico; o licenciador tem acesso):
- **Verificar sistema**: banco, leitores, licenças, backup, senhas, LGPD, HTTPS e serviço — sem alterar nada.
- **Executar testes**: roda a bateria automatizada num servidor isolado (dados temporários) e mostra o resultado por funcionalidade.
- Mapa completo em [docs/FUNCIONALIDADES.md](docs/FUNCIONALIDADES.md) (`npm run mapa:gerar`).

## Dispositivos e licenças
- Cada leitor facial precisa de **1 licença** (token). Em **Admin → Dispositivos** aparecem as licenças liberadas, em uso e disponíveis. O admin **não mostra vencimentos nem datas** — só se a licença está ativa ou inativa ("contate o fornecedor"); vencimentos e datas ficam no `/licenciador`.
- Excluir um dispositivo devolve a licença; licença vencida ou revogada desativa o leitor até ser renovada com outro token.
- Só aparecem os **modelos homologados** pela documentação Intelbras: SS 3531 MF Lite (validado em campo), SS 3541 MF Lite, SS 3532 MF, SS 3532 MF W, SS 3542 MF W, SS 5531 MF W, SS 5531 MF EX, SS 5541 MF W, SS 5532 MF W, SS 5542 MF W.
- Vários leitores funcionam juntos; o nome do leitor aparece no painel e nos relatórios.
- **Ações do dispositivo** (menu **Ações** de cada leitor conectado; permissão "Leitor"):
  - **Atualizar hora:** acerta o relógio do leitor com o do servidor e informa quanto ele estava diferente (o sistema também confere sozinho ao conectar e a cada 6 horas).
  - **Buscar acessos:** traz os acessos guardados no leitor que ainda não chegaram ao sistema.
  - **Saúde do leitor** (também com o leitor desconectado): situação, último contato e último acesso, diferença do relógio, pessoas e faces **no aparelho** × no sistema (alerta se faltar face no leitor ou houver pessoas cadastradas direto nele), envios com erro/pendentes, firmware e quais recursos da Intelbras ele libera.
  - **Câmera ao vivo:** imagem da câmera do leitor (`snapshot.cgi`) atualizada a cada 2 s enquanto a janela está aberta; nada é gravado.
  - **Reenviar todos os cadastros:** marca todas as pessoas como pendentes para aquele leitor e reenvia dados e fotos (após reset ou quando a saúde apontar faces faltando).
  - **Reset de fábrica…** (só o licenciador e os usuários com acesso total): "Manter usuários" (`resetSystemEx&type=1`) ou "Apagar tudo" (`type=0`, o sistema reenvia todas as pessoas quando o leitor voltar). Exige a senha e o nome do dispositivo digitado; a situação fica "Reset de fábrica…". Se o reset apagar IP/usuário/senha do aparelho, configure-o de novo no leitor e em Editar.
  - **Reiniciar dispositivo:** comando oficial `magicBox.cgi?action=reboot`; pede confirmação, a situação fica "Reiniciando…" e o leitor volta em 1 a 2 minutos (ao voltar, a hora é acertada e os cadastros pendentes são enviados). Nesse período o reconhecimento facial não funciona.

**Licenciador (fornecedor):** `http://<servidor>:3000/licenciador`. Tem acesso a tudo (todas as permissões do admin) e gera tokens com vencimento e cliente; os tokens são assinados e valem em qualquer instalação que tenha a mesma chave. No licenciador também ficam:
- **Revogar licenças:** por token completo ou id, com motivo; o dispositivo para na hora, o token não pode ser reinserido e a revogação não é desfeita ao importar um backup antigo (botão Desfazer). Vale na instalação onde foi feita.
- **Usuários com acesso total:** criados pelo licenciador, administram a escola por completo (todas as funcionalidades, inclusive reset de fábrica do leitor), entrando pelo login normal. **Não geram tokens** nem entram no licenciamento (tokens: só o licenciador ou o gerador de tokens do fornecedor). Ficam ocultos na lista de usuários da escola. Ativar/inativar, nova senha e excluir.
- **E-mail (SMTP):** configurado para o Brevo (`smtp-relay.brevo.com`, porta 587 STARTTLS, 465 SSL ou 2525). Usuário = "Login" de Brevo → SMTP & API; senha = **chave SMTP** (a chave de API não serve); remetente verificado no Brevo; botão **Enviar teste**. A chave fica cifrada.
  - **Manter a chave ativa:** o Brevo apaga a chave SMTP sem uso por mais de 90 dias. Com o SMTP configurado e o campo "Manter a chave ativa: e-mail semanal para" preenchido, o sistema envia **1 e-mail por semana** para esse endereço (verifica de hora em hora; se falhar, tenta de novo em 6 h). A tela mostra o último envio, o próximo e o último erro, com o botão **Enviar agora**. Vazio = desligado. O endereço padrão de novas instalações vem de `config.json` → `email.manterAtivaPara` (e é embutido no instalador junto com o licenciador).
- **Importar banco de dados** (backup `.cabk` com a senha).
- **Redefinir banco de dados:** volta a escola ao estado de instalação nova — apaga usuários da escola (e perfis personalizados), turmas, alunos, responsáveis, funcionários, vínculos, fotos e todo o histórico (acessos e retiradas), e recria o usuário `admin` com a senha inicial do `config.json` (troca exigida no primeiro acesso). Mantém o licenciador e os geradores de tokens, licenças e tokens (um token usado não volta a valer), revogações, identidade visual, e-mail, backup e retenção; os dispositivos ficam, a não ser que se marque "Também remover os dispositivos". Exige a senha do licenciador e digitar **REDEFINIR**; gera um backup de segurança antes e apaga as pessoas também dos leitores conectados (IDs novos nunca repetem os antigos).

A chave de assinatura e o acesso do licenciador **não ficam no código**: ficam em `config.json` → `licenca` (fora do git).
```bash
npm run licenca:configurar -- <login> <senha>              # máquina do fornecedor (gera chave nova)
npm run licenca:configurar -- <login> <senha> <segredo>    # instalação da escola (mesma chave do fornecedor)
```
Sem essa configuração a instalação não valida tokens nem tem acesso de licenciador.

## Responsáveis e funcionários
- **Funcionários** são cadastrados nos leitores (facial) mas **não entram na fila**.
- **Inativar**: a pessoa continua no leitor com validade vencida, então o leitor nega o acesso; reativar devolve o acesso sem reenviar a foto.
- **Dispositivos com acesso**: "Todos" (inclusive os cadastrados depois) ou só os selecionados.
- **Horários de entrada e saída**: no aluno (entrada = entrega, saída própria vale antes da da turma na retirada) e no funcionário (jornada).
- O histórico tem duas abas: **Histórico alunos** (retiradas e acessos de responsáveis/não identificados) e **Histórico funcionários** (frequência diária: o meio da jornada separa as batidas — 1ª antes do meio = entrada, última depois do meio = saída, as do meio = intervalo; entrada e saída adiantadas/no horário/atrasadas com as tolerâncias; sem entrada, sem saída e "em expediente"; passagens no leitor; Excel/PDF).
- **Recados e itens para devolver:** observação da entrada, itens deixados pelo responsável (remédio, objeto, documento) e avisos da secretaria ficam no aluno e aparecem no card de qualquer responsável que vier buscá-lo; os que exigem conferência bloqueiam o **Entregue** até o porteiro conferir (Devolvido / Não devolvido com motivo / Li e conferi). Aba **Recados** no admin com em aberto, histórico, Excel e PDF.

## LGPD
- **Retenção:** acessos e retiradas são mantidos por 12 meses e fotos registradas pelos leitores por 30 dias (configurável em Admin → Backup → Retenção de dados); depois são eliminados automaticamente. A política aparece no Histórico, no Excel e no PDF.
- **Consentimento:** modelo de termo em [docs/LGPD-TERMO-CONSENTIMENTO.md](docs/LGPD-TERMO-CONSENTIMENTO.md); marque *Termo de consentimento assinado* no cadastro (cadastros sem termo mostram o selo "Sem termo").
- **Acesso:** login individual com perfis; fotos só para usuários logados; senhas dos leitores cifradas no banco; backups criptografados.

## Backup
Aba **Backup** do admin: backup automático (diário, semanal ou a cada N horas), pasta de destino nesta máquina, quantos manter, backup imediato e download.

- O arquivo (`.cabk`) contém banco, fotos, logos e identidade, **criptografado** (AES-256-GCM). Só abre com a senha de backup.
- O servidor não guarda a senha: ele usa uma chave pública; a chave privada vai protegida pela senha dentro de cada backup.
- **Importar** é exclusivo do licenciador (`/licenciador` → Importar banco de dados), informando a senha. Antes de importar é feito um backup de segurança do estado atual.

Configuração inicial (uma vez por instalação):
```bash
npm run backup:configurar -- <senha>
```
Grave a senha em local seguro: sem ela nenhum backup pode ser restaurado.

## Usuários e perfis de acesso
Aba **Usuários** do admin. Cada usuário tem um perfil, e o perfil define as permissões:

| Permissão | Libera |
|---|---|
| Ver fila | Painel da TV |
| Confirmar entrega | Botão Entregue, observação e desfazer |
| Cadastros | Responsáveis, alunos e turmas |
| Histórico alunos / Histórico funcionários | Histórico, frequência e exportações |
| Leitor | Ações dos leitores (saúde, câmera ao vivo, atualizar hora, buscar acessos, reenviar, reiniciar) |
| Dispositivos | Cadastrar dispositivos e inserir tokens de licença |
| Backup | Configurar e executar backups |
| Identidade | Identidade visual |
| Usuários | Usuários e perfis |

Cada usuário pode ter um **e-mail** (opcional), usado no "Esqueceu a senha?".

Perfis padrão: **Administrador** (tudo), **Secretaria** (cadastros, histórico e painel) e **Portaria** (ver fila e confirmar entrega). A TV também exige login, e cada entrega registra **quem confirmou**.

## Identidade visual
Na aba **Identidade visual** do admin: nome da escola, logo e cores (primária: botões e etiqueta da turma; destaque: contador e chegada nova; **menu da administração**: cor da fonte e do passar o mouse, separadas para o modo claro e o escuro, vazio = padrão do tema; e **cores por item**: fonte e fundo de cada aba, normal e ao passar o mouse, separadas por modo; com prévia e aviso de pouco contraste). Os painéis abertos atualizam na hora.

**Logo recomendada:** SVG ou PNG com fundo transparente, horizontal ~4:1 (ex.: 800 × 200 px), mínimo 400 × 100 px, até 100 KB, legível sobre fundo claro. Exibida com 48 px de altura no painel e 36 px no admin.

**Tela de login:** logo própria (SVG/PNG transparente, exibida com até 72 px de altura), título, mensagem, cor de fundo e imagem de fundo (JPG/WEBP 1920 × 1080).

**Limite de imagens:** nenhuma imagem enviada pode passar de **100 KB** (fotos de alunos e responsáveis, logos e fundo). O servidor recusa arquivos maiores; o admin comprime ou reduz automaticamente antes de enviar (SVG acima de 100 KB precisa ser otimizado).

O tema base segue o design da Apple (getdesign.md/apple) — fonte do sistema (SF Pro / Segoe UI), raios, botões em pílula e vidro fosco —, com transições curtas e suaves que respeitam a opção "reduzir movimento" do sistema, e fica em `public/css/tema.css`.

**Paleta e logo SIPRE:** verde da logo `#38c808` em **todos os botões** (primários com texto escuro, contraste 7:1; secundários em tom suave de verde com borda verde) e nos destaques; links em verde mais fechado no claro para ficarem legíveis; botões de excluir/revogar continuam vermelhos; neutros levemente esverdeados no claro e o preto da logo `#0b0b0b` no escuro. A logo da SIPRE aparece no cabeçalho do painel, do admin e do licenciador e no topo das telas de login, ao lado do nome/logo da escola (que continua configurável em Identidade visual). Há duas versões em `public/img/` (texto grafite para o claro, texto branco para o escuro), geradas a partir da logo oficial (com o selo "11 anos"). Para trocar a logo: se ela vier com fundo preto (JPEG), tire o fundo com `node tools/logo-sem-fundo.js <logo.jpeg> <logo.png>` (usa o Edge, informa o verde dominante) e depois gere as versões com `npm run logo:gerar -- <logo.png>`. Instalações que nunca personalizaram as cores (azul padrão antigo) passam automaticamente para a paleta nova; cores personalizadas são mantidas. O **modo escuro** usa os mesmos tokens (`:root[data-tema="escuro"]`), controlado por `public/js/tema.js`; logos pensadas para fundo claro ganham uma placa clara discreta no escuro.

## Configuração (`config.json`)
| Chave | Descrição |
|---|---|
| `leitor.caminhoPush` | Caminho do receptor push (Servidor de Envio de Eventos, firmware ≥ 20250625) |
| `leitor.intervaloConsultaMs` | Intervalo de leitura dos acessos no leitor (padrão 1500 ms) |
| `painel.janelaFilaMinutos` | Acessos mais antigos que isso (ex.: lidos após queda) vão só para o histórico, sem entrar na fila |
| `admin.senha` | Senha inicial do usuário `admin` (usada só na primeira execução) |
| `licenca.segredo / licenciadorLogin / licenciadorSenhaHash` | Licenciamento (gerado por `npm run licenca:configurar`; nunca publicar) |
| `backup.chavePublica / chavePrivada` | Chaves de backup (geradas por `npm run backup:configurar`; a privada é protegida pela senha) |
| `https.porta / pfx / senha` | HTTPS na rede local (gerado por `npm run https:configurar`) |
| `cripto.chave` | Chave que cifra as senhas dos leitores no banco (gerada automaticamente) |
| `sessaoDias` | Duração da sessão de login (padrão 30 dias, renovada com o uso) |
| `identidade.nomeEscola/corPrimaria/corDestaque` | Padrões da identidade (o que for salvo pelo admin tem prioridade) |

## Estrutura
```
src/server.js         servidor HTTP, API REST, SSE, cabeçalhos de segurança (CSP)
src/intelbras.js      cliente da API do leitor (usuários, faces, eventos, hora)
src/digest.js         autenticação HTTP Digest
src/eventos.js        processamento de acessos e envio ao painel
src/sincronizacao.js  fila de sincronização e recuperação de eventos
src/db.js             banco SQLite (data/escola.db)
src/redefinicao.js    redefinição do banco de dados (licenciador)
public/*.html         só a estrutura das páginas (painel, admin, licenciador, redefinir-senha)
public/css/           estilos: tema.css (tokens do tema) + um arquivo por página
public/js/            scripts: tema.js, icones.js (ícones, marca, logo) + um arquivo por página
public/img/           logos do SIPRE (claro/escuro)
src/identidade.js     identidade visual configurável
src/relatorios.js     consultas do histórico, relatório de atrasos e exportação
src/horarios.js       horários de saída (período/turma), tolerâncias, pontualidade (entrega/retirada) e separação das batidas
src/auth.js           usuários, perfis, permissões e sessões
src/licencas.js       tokens de licença e acesso do licenciador
src/backup.js         backup criptografado, agendamento e importação
src/retencao.js       política de retenção (LGPD)
src/cripto.js         cifra de dados sensíveis no banco
tools/supervisor.js   reinicia o servidor se cair (usado pelo serviço)
tools/servico.js      instala o serviço do Windows
docs/INSTALACAO.md    guia de instalação (Windows)
docs/MANUAL.md        manual do usuário (genérico, sem marca), com sumário
docs/GUIA-INSTALACAO.md  passo a passo Linux + Windows e licenciamento (fornecedor; não vai nos pacotes)
docs/INSTALACAO-LINUX.md  guia de instalação no Ubuntu
docs/BLINDAGEM.md     chaves, licenças, atualizações assinadas e proteção da máquina (fornecedor; não vai nos pacotes)
instalador/linux/     instalar.sh, abrir-painel.sh, abrir-admin.sh, desinstalar.sh
src/dispositivos.js   cadastro e conexões dos leitores (modelos homologados)
public/licenciador.html  geração de tokens (fornecedor)
src/xlsx.js           gerador de planilhas .xlsx (sem dependências)
tools/simulador.js    simula um reconhecimento
docs/intelbras/       documentação oficial (PDF)
```

## Segurança do código
- **Cadastros sem memória:** nenhum campo deixa o navegador sugerir dados digitados antes (nomes, documentos, telefones) nem preencher senhas salvas fora das telas de login (`public/js/sem-memoria.js`). Sugestões gravadas antes desta versão somem ao limpar os "dados de formulário" do navegador.
- **Sem JavaScript inline:** os HTML não têm `<script>` embutido nem atributos `on...=`; todo o comportamento fica em `public/js/` e os estilos em `public/css/`. Fotos que não carregam são trocadas por um marcador por um listener central (`data-fallback`).
- **Cabeçalhos em todas as respostas:** CSP (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` e `Permissions-Policy` (câmera só no próprio site). Assim, uma falha de escape não vira código executável. Mantenha o padrão: nada de `onclick=`, `<script>` inline ou recursos de outros sites.
- **Login:** limite de tentativas (8 por login+IP e 30 por IP em 15 min), mesmo custo de tempo para login inexistente, cookie `HttpOnly`/`SameSite=Strict` (+ `Secure` no HTTPS); trocar a senha encerra as outras sessões.
- **Receptor de eventos do leitor** (`/notification`): só aceita a própria máquina ou o IP de um dispositivo cadastrado; o nome da foto do evento é montado só com números.
- **Leitores:** "Testar conexão" de um leitor salvo com outro IP/porta/usuário exige digitar a senha (a senha guardada nunca vai para outro endereço).
- **Backup:** pastas só em discos locais (caminhos de rede `\\\\servidor` são recusados); nomes de arquivo do backup validados antes de restaurar; um backup importado **não traz acessos de licenciamento** — licenciador e geradores continuam os da instalação e perfis da escola ficam só com permissões da escola.
- **Erros inesperados** respondem uma mensagem genérica (o detalhe fica no log).

## Dados e privacidade
Fotos e banco ficam em `data/` (fora do git). Contém **dados biométricos e fotos de menores** — ver Fase 7 do cronograma (LGPD, backup).
