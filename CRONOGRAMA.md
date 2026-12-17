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
| 6 | Validação em campo com o equipamento real | 30/11 – 03/12 | Em andamento (depende de você) |
| 7 | Implantação: serviço Windows, senha inicial, guia de instalação, testes automatizados | 28/11 | Concluído (falta instalar o serviço no PC da escola) |
| 8 | LGPD e segurança (termo, retenção de dados, cifrar senhas dos leitores, HTTPS) | 28/11 | Concluído (falta a escola colher os termos) |
| 9 | Piloto na escola (uma turma, uma semana) e ajustes | 08/12 – 19/12 | Pendente |
| 10 | Recados do aluno e itens para devolver (observação da entrada na saída, conferência obrigatória) — só SIPRE | 09/12 – 10/12 | Concluído |

---

## O que falta para finalizar

Tudo o que dependia de desenvolvimento foi resolvido em 28/11. O que resta depende de testes com pessoas reais e de ações na escola.

### Depende de você (validação em campo)
| # | Pendência | Previsão |
|---|---|---|
| 1 | Confirmar que pessoa **inativa** é negada pelo leitor ao passar o rosto | 30/11 |
| 2 | Testar com várias pessoas: responsável com 2+ filhos, funcionário (não entra na fila), rosto desconhecido | 30/11 – 01/12 |
| 3 | Teste de queda: cabo do leitor desconectado e servidor desligado durante reconhecimentos | 01/12 |
| 4 | Medir o tempo entre o reconhecimento e o item aparecer na TV (meta: até ~2 s) | 01/12 |
| 5 | Trocar a senha do admin no próximo login (agora obrigatório) | no próximo acesso |
| 6 | Ativar o backup automático em disco externo/pasta sincronizada e testar uma restauração completa | 03/12 |
| 7 | Instalar o serviço no computador da escola: `npm run servico:instalar` como Administrador (ver [guia](docs/INSTALACAO.md)) | na implantação |

### Depende da escola
| # | Pendência | Previsão |
|---|---|---|
| 8 | Colher o **termo de consentimento** (modelo em `docs/LGPD-TERMO-CONSENTIMENTO.md`, revisar com o jurídico) e marcar no cadastro | antes do piloto |
| 9 | Definir o encarregado (DPO) e confirmar os prazos de retenção (padrão 12 meses / 30 dias) | antes do piloto |
| 10 | Piloto com uma turma por uma semana | 08/12 – 19/12 |

### Resolvido em 28/11 (antes pendente)
- [x] Troca obrigatória da senha inicial e de senhas definidas por outra pessoa (a API bloqueia tudo até trocar)
- [x] Serviço do Windows (tarefa agendada como SYSTEM ao ligar) + supervisor que reinicia o servidor se cair, com logs rotativos — reinício automático **testado**
- [x] Guia de instalação (`docs/INSTALACAO.md`): IP fixo, firewall, licença, backup, HTTPS, serviço, TV, conferência final
- [x] Retenção LGPD: eliminação automática (12 meses de histórico, 30 dias de fotos de eventos, configurável) e **política explícita no Histórico, no Excel e no PDF**
- [x] Registro do termo de consentimento em responsáveis e funcionários, com selo "Sem termo"; modelo de termo
- [x] Senhas dos leitores cifradas no banco (AES-256-GCM, chave fora do banco)
- [x] HTTPS na rede local (`npm run https:configurar`, porta 3443) — webcam funciona a partir de outros computadores
- [x] Relógio dos leitores conferido a cada 6 horas, além da conexão
- [x] Código sem uso removido (stream attach) e chaves antigas do `config.json`
- [x] Testes de integração no repositório: `npm test` executa 10 testes (5 de integração cobrindo senha inicial, permissões, fila, licenças, cifra, retenção e backup)

### Entregue em 28/11 (rodada 11)
- [x] Licenciador com acesso garantido a **todas** as rotas e dados — verificado por teste automatizado que percorre a tabela de rotas (inclui rotas futuras)
- [x] Mapa de funcionalidades (32 itens, `docs/FUNCIONALIDADES.md`, gerado por `npm run mapa:gerar`)
- [x] Aba **Diagnóstico**: verificação do sistema (banco, leitores, licenças, backup, senhas, LGPD, HTTPS, serviço) e **Executar testes** pela interface, com resultado por funcionalidade
- [x] Busca robusta no Histórico: sem acentos, várias palavras, frase entre aspas; por responsável, aluno, turma, documento, observação, leitor e **quem entregou**; filtros de turma, entregue por, horário e espera mínima
- [x] 27 testes automatizados cobrindo as 32 funcionalidades

### Entregue em 28/11 (rodada 12)
- [x] Arquivos `.bat` para qualquer máquina: `instalar.bat` (instalação em um passo), `iniciar-servidor.bat`, `parar-servidor.bat`, `instalar-atalhos.bat` (Inicialização + Área de Trabalho)
- [x] Supervisor com trava: nunca roda duas cópias (atalho, área de trabalho e serviço podem coexistir)
- [x] Validação independente (subagente) e correções:
  - licenciador: trocar o login no config revoga o anterior; backup importado não traz licenciadores nem apaga o histórico de tokens; usuário da escola com o mesmo login não é tomado; a escola não fica sem gestor de usuários por causa do licenciador oculto
  - busca: `%` e `_` como texto; aspas soltas ignoradas; até 20 termos (erro claro acima disso); ª/º; datas e horários inválidos recusados; faixa de horário que atravessa a meia-noite; "entregue por" sem diferenciar maiúsculas
  - diagnóstico: sem falso OK (leitores pausados, pendências, HTTPS que não subiu, serviço desativado, senha inicial em qualquer usuário); não cria pasta ao verificar; tolera arquivos de configuração corrompidos; parser de testes com subtestes, SKIP/TODO e erros de várias linhas; testes encerrados de fato se passarem do tempo
  - mapa: 40 funcionalidades (incluídas operação dos leitores, simulação, barra de status, download/pastas de backup, fotos de eventos, painel, início automático e HTTPS)
- [x] 36 testes automatizados (5 arquivos) cobrindo 38 funcionalidades; 2 de validação manual (HTTPS e efeitos visuais/sonoros do painel)

### Entregue em 28/11 (rodada 13)
- [x] **Identidade visual Apple** (getdesign.md/apple): fundo `#f5f5f7`, cartões brancos com raio de 18 px e borda fina, sem sombras, tinta `#1d1d1f`, um único azul de ação `#0066cc` (foco `#0071e3`), fonte do sistema (SF Pro / Segoe UI) com pesos 400/600, botões em pílula, cabeçalhos de vidro fosco
- [x] **Interação e transições, sem excesso**: abas como controle segmentado com indicador deslizante; conteúdo e linhas das tabelas entram suavemente ao trocar de aba; números dos resumos contam até o valor; janelas abrem e fecham com escala e fundo desfocado; avisos em pílula com mola; botões encolhem ao clicar; fila da TV com entrada em mola, saída deslizando, brilho de chegada e contador que "pula"; indicador de status com pulso suave; tudo desligado com "reduzir movimento" do sistema
- [x] `.bat` fecham sozinhos e o servidor roda em segundo plano, sem janela

### Entregue em 28/11 (rodada 14)
- [x] **Instalador de arquivo único** (`npm run instalador:gerar` → `dist\RetiradaEscolar-Instalador-1.0.0.exe`, 29 MB), feito com o IExpress do Windows
  - inclui o Node.js 22 oficial (baixado de nodejs.org e verificado pelo SHA-256) → instala sem internet
  - pede administrador, copia para `C:\RetiradaEscolar`, configura (admin, licença, backup), firewall, atalhos e inicia o servidor
  - atualização mantém `data\` e `config.json`
  - validado: extração, conteúdo (sem dados/segredos/testes), configuração e início do servidor a partir da cópia instalada
- [ ] Validar o instalador numa máquina limpa (sem Node.js) — a instalação do Node e o pedido de administrador só podem ser testados lá
- [x] Versão 1.0.0
- [x] Licenciador e chaves de backup **embutidos** no instalador (`npm run instalador:configurar`; dados só no config.json local, senha como hash) — validado: instalação a partir do .exe aplica o licenciador e o login dele funciona
- [x] Painel: som ativado uma vez fica lembrado no navegador (volta sozinho ao reabrir se o site tiver som permitido; senão, o primeiro toque na tela reativa)

### Entregue em 28/11 (rodada 15)
- [x] **Revogação de licenças** no licenciador (F41): por token completo ou id, com motivo; o dispositivo para na hora, o token não pode ser reinserido; revogação mantida nos backups (importar backup antigo não desfaz); botão Desfazer
- [x] Licenciador lista as licenças desta instalação e os tokens revogados; histórico de tokens com botão Revogar
- [x] Admin da escola não vê vencimento nem datas das licenças (API também oculta); vê só ativa/inativa — o licenciador continua vendo tudo
- [x] Regra fixa: após qualquer alteração, regenerar o instalador (CLAUDE.md)

### Entregue em 29/11 (rodada 16)
- [x] **E-mail opcional no cadastro de usuário** (validado, aparece na lista e na busca)
- [x] **"Esqueceu a senha?"** nas telas de login do admin e do painel (F42): link por e-mail de uso único, válido por 30 min; resposta igual exista ou não o usuário; limite de 5 pedidos/15 min por IP; ao redefinir, todas as sessões caem; o link só aparece quando o SMTP está configurado
- [x] **Configurador de SMTP no licenciador** (F43), com padrões do Brevo (smtp-relay.brevo.com, 587 STARTTLS / 465 SSL / 2525), login SMTP + chave SMTP (cifrada), remetente verificado, endereço do sistema para os links e **Enviar teste**
  - cliente SMTP próprio (Node puro, sem dependências)
  - validado: teste automático com servidor SMTP falso (envio, link, redefinição) e conexão real ao Brevo nas portas 587, 2525 e 465 até a autenticação
- [ ] Configurar com a conta Brevo real (login, chave SMTP e remetente verificado) e enviar um teste

### Entregue em 29/11 (rodada 17)
- [x] **Modo escuro** no painel de retirada, no admin e no licenciador (e nas telas de login e de redefinir senha) — F44
  - botão no cabeçalho alterna Automático (segue o Windows) → Claro → Escuro; escolha lembrada em cada navegador
  - paleta escura no estilo Apple (cinzas do sistema, verde/laranja/vermelho mais claros), transição suave na troca, sem piscar ao abrir
  - logos pensadas para fundo claro ganham uma placa clara discreta no escuro
  - validado com capturas do painel, admin, janela de edição, licenciador e login nos dois temas

### Entregue em 29/11 (rodada 18)
- [x] **Usuários com acesso total** (F45): o licenciador cria usuários ocultos com administração completa da escola (todas as funcionalidades, inclusive reset de fábrica do leitor), sem gerar tokens
  - não revogam, não importam backup, não configuram e-mail, não veem licenças nem dados da escola (todas as rotas da escola respondem 403; o admin redireciona para a tela de tokens)
  - cada gerador vê só os tokens que gerou; o licenciador vê todos, com "gerado por"
  - licenciador cria, inativa (derruba a sessão), redefine senha e exclui; senha inicial trocada no 1º acesso; ocultos para a escola
  - validado: teste com varredura de todas as rotas + capturas da tela do gerador e da seção no licenciador

### Entregue em 29/11 (rodada 19) — correção
- [x] **Painel não mostrava o aluno vinculado depois**: ao salvar responsável, aluno ou turma, os painéis abertos agora recebem a fila atualizada na hora (antes só atualizavam no próximo reconhecimento ou recarregando)
- [x] **Vínculo também pelo cadastro do aluno** ("Responsáveis que podem retirar", com pesquisa) — F46
- [x] Confirmação ao salvar: quantos alunos ficaram vinculados ao responsável (ou "sem alunos vinculados")
- [x] Validado: teste com stream do painel (SSE) recebendo a fila nova após editar responsável e aluno; captura do formulário
- [x] Vínculo Lucas × Igor (dados reais) refeito pela interface: o salvamento anterior não havia gravado o aluno
- [x] **Card do painel com vários alunos**: 1–2 alunos em fotos grandes; 3+ em lista compacta de 2 colunas (3 na largura toda); 9+ rola dentro do card; "Vai retirar · N alunos"; nomes longos em até 2 linhas; cards não esticam até o mais alto da linha (validado por capturas em 1920, 1366 e 900 px)

### Entregue em 29/11 (rodada 20)
- [x] Admin → Dispositivos sem o card "Próximo vencimento" e sem colunas de datas (Licença até, Vencimento, Inserida em) para todos, inclusive o licenciador; a mensagem ao inserir token não mostra data. Vencimentos ficam só em `/licenciador`
- [x] Documentação revisada: README (modo escuro, esqueceu a senha, e-mail no usuário, SMTP/Brevo, revogação, geradores de tokens, vínculo pelo aluno, card com vários alunos, instalador com embutido) e guia de instalação ("Depois de instalar")

### Entregue em 29/11 (rodada 21)
- [x] Confirmado: um aluno pode ser vinculado a vários responsáveis (pelo responsável ou pelo aluno; a lista de alunos mostra todos)
- [x] **Aviso de aluno já retirado hoje** no painel: card em cor de alerta quando todos os alunos do responsável já foram entregues hoje (por outro responsável ou pelo mesmo), com quem retirou e o horário; botão "Ciente" (registra "Aluno(s) já retirado(s) anteriormente" se a observação estiver vazia). Retirada parcial: alunos já entregues riscados com selo "Retirado" e aviso "N alunos já foram retirados hoje". Atualiza ao vivo em cards já abertos; vale só para o dia; desfazer remove o aviso
- [x] Testes F47 (vários responsáveis, parcial, total, mesmo responsável, desfazer, retirada de ontem não conta) — 43/43; capturas em 1920/1366/900 px nos dois temas

### Entregue em 29/11 (rodada 22)
- [x] **E-mail semanal que mantém a chave SMTP do Brevo ativa** (o Brevo apaga chaves sem uso por 90 dias): com SMTP configurado, envia 1 e-mail por semana ao destino definido em Licenciador → E-mail (SMTP) → "Manter a chave ativa" (verificação de hora em hora, nova tentativa em 6 h após falha). Tela com último envio, próximo, erro e botão "Enviar agora"
- [x] Destino padrão fora do git (`config.json` → `email.manterAtivaPara`), embutido no instalador (`instalador.email`) e aplicado pelo `instalar.js`
- [x] Teste F48 (desligado sem destino, validação, só licenciador, envio, próximo em 7 dias, falha registrada) — 44/44
- [ ] Em campo: conferir a chegada do primeiro e-mail semanal com a conta Brevo real

### Entregue em 29/11 (rodada 23)
- [x] **Nova paleta Lima e Lima** mantendo fonte, raios, pílulas e vidro do design Apple: todos os botões no verde da logo `#38c808` (primários com texto escuro, 7:1; secundários em verde suave com borda verde; excluir/revogar seguem vermelhos), links em verde mais fechado no claro, neutros esverdeados, foco verde; escuro com o preto da logo `#0b0b0b`. Padrões da identidade visual atualizados; instalações com o azul padrão antigo migram sozinhas (cores personalizadas são mantidas)
- [x] **Logo Lima e Lima** no cabeçalho do painel, do admin e do licenciador e no topo de todos os cartões de login (inclusive troca de senha e "Esqueceu a senha?"); versões para claro (texto grafite) e escuro (texto branco) geradas por `npm run logo:gerar` (Node puro)
- [x] **Fila de retirada na paleta Lima e Lima**: "já retirado" sem laranja — todos retirados = card invertido (preto no claro, claro no escuro) com borda e faixa no verde da logo; parcial = borda grafite e faixa preta com texto verde; selo "Retirado" grafite; espera de 5–9 min em negrito (vermelho só a partir de 10 min); "Nenhum aluno vinculado" em cinza com filete verde
- [x] Teste F49 — 45/45; capturas do login, painel (1600 px e celular), admin e licenciador nos dois temas

### Entregue em 29/11 (rodada 24)
- [x] **Logo oficial atualizada** (logo com selo "11 anos", fundo preto removido): versões para claro e escuro em `public/img/`, maiores no login e nos cabeçalhos; nova ferramenta `tools/logo-sem-fundo.js` e quantização no `logo:gerar` (PNGs de ~30 KB)
- [x] **Paleta ajustada ao verde da logo oficial** `#38c808` (botões com texto escuro, contraste 7,5:1; links `#237c05` no claro); instalações com o verde anterior `#6cbd45` ou o azul antigo migram sozinhas
- [x] **Vídeo institucional** (2min19, 1920×1080, modo escuro, escola fictícia "Demonstração", narração masculina neural pt-BR): login, turma, aluno, responsável com vínculo, vários responsáveis, funcionário, painel com chegada/entrega, aviso de aluno já retirado e histórico (chegada, entrega, espera, quem confirmou; acessos liberados e negados; Excel/PDF). Gravado em instância isolada com leitor simulado e pessoas fictícias (avatares ilustrados) — `dist/video/` (fora do git)

### Entregue em 04/12 (rodada 25)
- [x] **Redefinir banco de dados** no licenciador (só o licenciador principal; geradores e escola não acessam): mostra o que será apagado (com contagens) e o que será mantido; exige a senha do licenciador e digitar REDEFINIR; gera backup de segurança antes
- [x] Apaga usuários da escola e perfis personalizados, turmas, alunos, responsáveis, funcionários, vínculos, fotos, acessos e retiradas; recria os perfis padrão e o `admin` com a senha inicial (troca obrigatória); encerra as sessões da escola (o licenciador continua logado)
- [x] Mantém licenciador, geradores, licenças e tokens (token usado não volta a valer), revogações, identidade visual, SMTP, backup e retenção; opção de também remover os dispositivos (licenças voltam a ficar disponíveis)
- [x] Leitores: as pessoas são removidas dos leitores conectados em segundo plano; IDs de pessoas não são reaproveitados e a leitura de eventos continua "de agora" (não reimporta acessos antigos do aparelho)
- [x] Teste F50 (bloqueios, frase/senha erradas, apagamento, admin inicial, licenças e identidade mantidas, IDs novos) — 46/46

### Entregue em 04/12 (rodada 26) — qualidade e segurança do código
- [x] **Frontend sem código embutido:** CSS e JS saíram dos HTML para `public/css/` e `public/js/` (o admin.html caiu de 122 KB para ~2,5 KB); compartilhados em `css/tema.css`, `js/tema.js`, `js/icones.js`; handlers `onerror=` inline trocados por listener central; janela de impressão sem script inline; favicon com a logo
- [x] **CSP e cabeçalhos de segurança** em todas as respostas (script-src 'self', frame-ancestors 'none', nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy); varredura no navegador sem nenhuma violação de CSP nem erro de JS (todas as páginas e abas do admin, formulários abertos)
- [x] **Auditoria do backend por agente** e correções: receptor push restrito a leitores cadastrados/loopback e nome de foto só numérico (antes permitia gravar arquivo em qualquer pasta sem login); URL malformada não derruba mais o servidor; erro inesperado não derruba nem expõe detalhes; backup forjado não concede acesso de licenciamento; limite de tentativas de login e hash fictício fixo; troca de senha encerra outras sessões; cookie Secure no HTTPS; teste de leitor com outro IP exige a senha; pastas de backup só locais; nomes de arquivo do backup validados; caminho estático restrito a public/ (com separador)
- [x] **Revisão independente por um segundo agente** e correções: importação e saneamento do backup numa única transação (nomes reservados renomeados sem colisão, perfis ocultos estranhos removidos, login do licenciador não pode ser tomado por usuário do backup); push de leitor cadastrado por nome de máquina (DNS com cache); mensagens úteis mantidas (leitor com usuário/senha inválidos, envio grande demais, JSON malformado); byte nulo na URL → 400; nome de foto de evento sem colisão; link "voltar" sem javascript:; impressão espera a janela carregar; PDFs pessoais na raiz ignorados pelo git
- [x] Testes F51 (CSP, páginas sem script inline, URL malformada, push malicioso, limite de login, teste de leitor, pasta de rede, backup forjado com colisão de nomes) — 48/48

### Entregue em 05/12 (rodada 27)
- [x] **Ações do dispositivo** em Admin → Dispositivos: menu "Ações" por leitor conectado com **Atualizar hora** (mostra quanto o relógio estava diferente), **Buscar acessos** e **Reiniciar dispositivo** (comando oficial `magicBox.cgi?action=reboot`, confirmação, situação "Reiniciando…" até o leitor voltar; permissão "Leitor")
- [x] Teste F52 com leitor simulado (conexão, hora enviada ao aparelho, reboot recebido, situação, permissões) — 49/49; menu validado nos temas claro e escuro, sem erros de JS/CSP
- [x] **Redefinir dispositivo:** atendido na rodada 29 (reset de fábrica, duas versões)
- [ ] Em campo: reiniciar o leitor real (192.168.1.201) e conferir a volta automática

### Entregue em 05/12 (rodada 28)
- [x] **Responsável atrasado:** horários de saída por período (Manhã/Tarde/Integral) em Admin → Turmas, com horário próprio por turma e tolerância (padrão 10 min)
- [x] Atraso gravado na chegada (`fila_retirada.atraso_min` / `saida_prevista`); com alunos de turmas diferentes vale o maior atraso; mudar horários não altera o histórico
- [x] Painel: selo "Atrasado N min" no card (temas claro e escuro)
- [x] Histórico: coluna Atraso, cartão "Atrasos", filtro "Só responsáveis atrasados" (também no Excel/PDF) e seção **Atrasos de responsáveis** (resumo, ranking por responsável e por aluno, exportação Excel/PDF)
- [x] Teste F53 (validação, permissões, horário próprio × período, cálculo, filtro, relatório, histórico preservado) — 50/50; telas sem erros de JS/CSP
- [ ] Em campo: conferir com a escola os horários reais de saída de cada período

### Entregue em 05/12 (rodada 29)
- [x] Nova documentação Intelbras analisada (43 PDFs): catálogo de endpoints e recursos × firmware em `docs/API-INTELBRAS.md`
- [x] **Reset de fábrica** (doc oficial `magicBox.cgi?action=resetSystemEx`): "Manter usuários" (type=1) e "Apagar tudo" (type=0, reenvio automático das pessoas); só licenciador, senha + nome do dispositivo
- [x] **Saúde do leitor**: relógio, firmware e recursos liberados, pessoas/faces no aparelho × sistema, envios com erro/pendentes, alertas
- [x] **Câmera ao vivo** (`snapshot.cgi`, a cada 2 s, sem gravar) e **Reenviar todos os cadastros**
- [x] Correção da tradução dos códigos de recusa de foto (tabela estava deslocada uma posição; 286064926 = foto duplicada)
- [x] Teste F54 (saúde, câmera, reenviar, reset: permissões, senha, confirmação, type=0/1) — 51/51; telas claro/escuro sem erros de JS/CSP
- [ ] Em campo: validar contagens, câmera e reset (type=1, depois type=0) no leitor real — o PC estava sem cabo na rede do leitor em 05/12
- [ ] Atualizar o firmware do leitor (atual 2025-06-18) para liberar foto duplicada, distância máxima etc.
- [x] Item "Redefinir dispositivo" da rodada 27 atendido pelo reset de fábrica

### Entregue em 05/12 (rodada 30 — branch sipre)
- [x] **Marca SIPRE** (Sistema Integrado de Proteção e Retirada Escolar) no lugar da Lima e Lima: logo nos cabeçalhos do painel, admin e licenciador, nos cartões de login e no favicon (versões claro/escuro em `public/img/sipre-logo-*.png`, geradas por `npm run logo:gerar`); textos, classes e documentação renomeados. Só na branch `sipre`; a `main` continua com Lima e Lima

### Entregue em 05/12 (rodada 31 — branch sipre)
- [x] **Instalação no Ubuntu** (`npm run instalador:linux` → `dist/SIPRE-Linux-<versão>.tar.gz`, offline, Node.js 22 embutido com SHA-256 conferido): `sudo bash instalar.sh` instala em `/opt/sipre`, cria o usuário de sistema `sipre` e o serviço systemd `sipre` (sobe ao ligar, reinicia se cair, sem privilégios, `ProtectSystem/ProtectHome`), atalhos **SIPRE - Administração** e **SIPRE - Painel de Retirada** (Área de Trabalho e menu), painel em tela cheia (Firefox quiosque, perfil próprio, som liberado, sem restaurar sessão) ao entrar, login automático opcional (GDM), tela sem apagar/bloquear, suspensão desativada, fuso conferido, ufw, pasta `/srv/sipre-backup`; reinstalar atualiza mantendo `data/` e `config.json`; `desinstalar.sh`. Guia em `docs/INSTALACAO-LINUX.md`
- [x] Diagnóstico reconhece o serviço systemd; atalho de backup `/srv/sipre-backup` no seletor de pastas
- [x] Validado num Ubuntu 22.04 com systemd (WSL): instalação, serviço como `sipre`, permissões (usuário da tela sem acesso a dados/config), reinício após `kill -9`, backup em `/srv/sipre-backup` e cópia pelo usuário da tela, atualização mantendo senha/dados, login automático no `custom.conf`, desinstalação; teste F55 — 52/52
- [ ] Na máquina da escola: conferir com interface gráfica (atalhos, painel em quiosque após reboot, som pela saída HDMI; ligar pelo botão abre o painel sozinho)

### Entregue em 05/12 (rodada 32 — branch sipre): blindagem
- [x] **Licença com chave pública (Ed25519)**: a escola recebe só a chave pública (confere, não gera); a privada fica só no `config.json` do fornecedor. Tokens **CA2** opcionalmente presos ao **código da instalação** (machine-id; clonar máquina/banco invalida) e à **série do leitor** (troca automática pela licença da série certa; "Renovar"). `npm run licenca:token` gera offline; `/licenciador` da escola mostra o código e não gera; CA1 (HMAC) só onde ainda houver segredo. Instaladores embutem só a chave pública (`tools/embutido.js`)
- [x] **Atualização por pacote assinado** (`npm run atualizacao:gerar` → `.sipre`): Admin → Diagnóstico → Atualizar sistema; servidor confere, unidade `sipre-atualizar` (root) confere de novo com `/etc/sipre/chave-publica`, troca o programa, mantém dados/config e **volta sozinha** se o servidor não subir; recusa outra chave, adulteração e versão igual/antiga
- [x] **Instalador endurecido**: `/opt/sipre` legível só pelo serviço (root:sipre 750/640), atalhos em `/usr/local/lib/sipre`, backup em grupo `sipre-backup` só leitura, opção de tirar o sudo do usuário da tela (nunca do último administrador)
- [x] Guia `docs/BLINDAGEM.md` (chaves, emissão, atualizações, BIOS, GRUB com senha, LUKS/TPM, Tailscale, INPI/contrato) — fora dos pacotes
- [x] Validado no Ubuntu 22.04 (WSL): tela sem acesso ao código; token de outra instalação recusado e desta aceito; escola não gera token; atualização aplicada; reenvio recusado; pacote alterado recusado; pacote quebrado revertido sozinho. Testes F56/F57 — 58/58
- [x] Par de chaves Ed25519 criado no config.json do fornecedor (cópia de segurança obrigatória)
- [ ] Na máquina da escola: conta administradora própria, sudo removido da escola, senha de BIOS/GRUB; registro INPI e contrato de licença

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
- [x] **Painel dentro da administração** (sipre): botão *Painel de retirada* abre a fila em tela cheia por cima do admin; *Administração* no painel volta. No Ubuntu, um atalho só (**SIPRE**) e uma janela só, que liga já no painel. Admin também em tela cheia (botão no topo; volta sozinha ao retornar de outra aba)
- [x] Histórico de retiradas e de acessos com período (de/até, Hoje, 7 dias, Este mês), busca, situação, resultado, **leitor** e **tipo de pessoa**
- [x] Resumo do período: total, entregues, aguardando, espera média
- [x] **Histórico em duas abas** (sipre): alunos/responsáveis e funcionários; **frequência diária** dos funcionários com a jornada do cadastro; horários de entrada/saída no aluno e no funcionário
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

### Fase 7 — Implantação — concluída
- [x] Troca obrigatória da senha inicial (admin) e de senhas definidas pelo administrador
- [x] Serviço do Windows: `npm run servico:instalar | status | parar | iniciar | remover`
- [x] Supervisor com reinício automático (espera crescente até 60 s) e logs em `data/logs/servidor.log` (5 arquivos de 5 MB)
- [x] Guia de instalação completo em `docs/INSTALACAO.md`
- [x] 10 testes automatizados (`npm test`), incluindo integração com servidor isolado

### Fase 10 — Recados e itens para devolver (SIPRE) — concluído
Regra: a observação digitada na entrega e os recados cadastrados pela secretaria aparecem em todo card seguinte do aluno, com qualquer responsável autorizado. O que foi marcado "Conferir na saída" e todo item para devolver bloqueiam o "Entregue" da saída até o conferente marcar "Li e conferi" ou "Devolvido"/"Não devolvido" (com motivo). Aviso vale no dia; item fica em aberto até a baixa.
- [x] Etapa 1 — Banco e regras no servidor: tabela de recados ligada ao aluno, validade (aviso no dia, item até a baixa), recados nos cards, bloqueio do "Entregue" no servidor, correção de tipo da passagem, permissão "recados", tempo real
- [x] Etapa 2 — Painel — card de entrega: observação vira recado do aluno, "Conferir na saída", "+ Item para devolver" (categoria e descrição, escolha dos irmãos)
- [x] Etapa 3 — Painel — card de saída: bloco "Recados" (observação da entrada, recados da secretaria, itens em aberto), "Li e conferi", "Devolvido"/"Não devolvido" com motivo, "Entregue" bloqueado até conferir
- [x] Etapa 4 — Painel — apoio: "Mudar para retirada/entrega" no card e contador "Recados (N)" com a lista do dia (só leitura)
- [x] Etapa 5 — Admin — aba "Recados": em aberto agora, criar/editar/excluir, dar baixa, histórico com filtros, Excel e PDF; selo de item em aberto na lista de alunos
- [x] Etapa 6 — Integração: retenção (LGPD), backup, redefinir banco, exclusão de aluno, perfis padrão
- [x] Etapa 7 — Testes automáticos, conferência no navegador, documentação, pacotes (.sipre, Linux, .exe)

### Fase 8 — LGPD e segurança — concluída
- [x] Retenção configurável com eliminação automática a cada 6 horas; política exibida no Histórico, Excel e PDF, com alerta quando o período escolhido é anterior ao limite
- [x] Termo de consentimento: modelo (`docs/LGPD-TERMO-CONSENTIMENTO.md`) e registro da data no cadastro
- [x] Senhas dos leitores cifradas no banco; HTTPS opcional na rede local
- [x] Já existentes: login individual por perfil, fotos protegidas, backups criptografados, segredos fora do código

### Fase 5 — Resiliência offline — concluída
- [x] Tudo roda na rede local, sem internet e sem CDN
- [x] Cadastros feitos com o leitor fora do ar são enviados quando ele volta (inclusive exclusões e inativações)
- [x] Reconhecimentos feitos com o servidor desligado entram ao religar (fila só para os dos últimos 10 min) — **validado**
- [x] Leitor lento ou fora do ar não é mais confundido com "conectado"

---

## Registro de andamento

| Data | Atualização |
|---|---|
| 17/12/2026 (75) | **SIPRE 1.2.0:** (1) **CPF do aluno opcional** (em branco grava vazio; se informado, continua validado, único e diferente do CPF de responsável; edição pode apagar). (2) **Acesso negado no painel:** passagem negada no leitor (responsável, funcionário ou rosto não cadastrado), recente, aparece acima da fila em vermelho (chacoalha/pulsa) com foto do leitor, nome, vínculo/alunos, horário, leitor, motivo e **"Comparecer à secretaria"**, até a portaria clicar em **Ciente** (fica registrado quem); mesma pessoa repetida = um aviso; desconhecidos em 2 min = um aviso; continua no histórico de acessos (`src/negados.js`). (3) **Entrega = 1º registro do aluno no dia** (por qualquer responsável); os seguintes são retirada; leitura repetida com o card ainda na fila (30 min) não duplica; "Trocar para…" continua corrigindo. Manual e mapa atualizados (F64, F65). Testes 82/82. |
| 13/12/2026 (74) | **Versionamento:** a versão deixa de ficar fixa em 1.0.0 — versão semântica (correção 1.1.0→1.1.1; novidade →1.2.0). Esta entrega é a **1.1.0** (tudo desde a instalação de 05/12, que passa a ser a 1.0.0). Novidades de cada versão em `src/novidades.js`, mostradas em Admin → Diagnóstico → Versão e atualização ("Novidades desta versão" e "Versões anteriores"). Os geradores (.sipre, Linux, Windows) recusam gerar se a versão do package.json não tiver novidades registradas; teste garante isso. Servidor de teste mostra "código-fonte, sem build" em vez de "desenvolvimento". Guias com o nome do pacote sem número fixo. Testes 80/80. |
| 13/12/2026 (73) | **Identidade visual:** botões **Exportar cores (JSON)** e **Importar cores (JSON)** no Menu da administração — levam as cores do menu (gerais e de cada item, modo claro e escuro) para outra instalação. A importação valida o arquivo (formato, cores #RRGGBB), ignora e avisa itens que não existem no menu, carrega no formulário com prévia e só grava ao Salvar. Testado no navegador: exportar → voltar ao padrão → importar → salvar reproduz as cores. Testes 78/78. |
| 13/12/2026 (72) | **Históricos — mesmos filtros de atraso e chegada antecipada nos dois:** alunos ganham no filtro Pontualidade e em cartões clicáveis **Entrega atrasada / Entrega adiantada / Retirada adiantada / Retirada atrasada** (além de fora do horário e no horário), como os funcionários já tinham com entrada/saída; funcionários ganham o cartão **Saídas atrasadas**. Resumos dos PDFs com as mesmas contagens; título do Excel com o filtro. Teste de integração ampliado. Testes 78/78. |
| 13/12/2026 (71) | **Históricos — pontualidade mais clara:** no de alunos, o filtro **Pontualidade** saiu de "Mais filtros" e fica ao lado do Leitor; a coluna "Horário" virou **Pontualidade** (tela, Excel e PDF); os cartões **Atrasados/Adiantados** filtram com um clique. No de funcionários, os cartões **Entradas atrasadas/adiantadas** e **Saídas adiantadas** filtram com um clique; "Só dias com ocorrência" virou a opção **Com ocorrência** do filtro Pontualidade; entrada adiantada/saída atrasada aparecem em selo (antes, texto cinza). Textos que apontavam a tolerância para Turmas corrigidos. Testes 78/78. |
| 13/12/2026 (70) | **Painel:** o card mostra sempre a etiqueta do tipo — **Entrega** ou **Retirada** — e, ao lado, o botão **Trocar para retirada/entrega** (antes era só a pergunta "É uma entrega?/É uma retirada?" e o card de retirada não tinha etiqueta). A troca continua servindo só para corrigir a classificação feita pelo horário do aluno. Manual e mensagens atualizados. Testes 78/78. |
| 13/12/2026 (69) | **Painel:** card de aluno **atrasado ou adiantado** (entrada e saída) chama atenção: borda vermelha grossa, faixa vermelha no topo ("ATRASADO 45 min · saída prevista às 13:51"), chacoalha ao chegar e pulsa enquanto espera; some quando os alunos já saíram; redesenha na hora se o porteiro corrige entrega/retirada; respeita "reduzir movimento" do sistema. **Relatórios:** histórico de funcionários ganha o filtro **Pontualidade** (fora do horário, entrada atrasada/adiantada, saída adiantada/atrasada, no horário) na tela, Excel e PDF; no de alunos, o filtro "Atrasados" passa a incluir registros antigos sem situação gravada. Testes 78/78 (F58 ampliado). |
| 13/12/2026 (68) | Tolerância do **funcionário** saiu da aba Turmas e foi para o topo da aba **Funcionários** (cartão próprio); a aba Turmas ficou só com a tolerância do **aluno**. Cada cartão salva só o seu valor (valores já salvos foram mantidos). Manual atualizado. Testes 78/78. |
| 13/12/2026 (67) | Histórico de alunos com a coluna **Recados/itens** (tela, Excel e PDF): na linha da entrada, os itens/recados registrados naquela passagem (ex.: objeto deixado); na linha da saída, o que foi conferido/devolvido/não devolvido (com motivo) ou exibido. A busca do histórico encontra pelo texto do item. Tabela do histórico sem quebra de palavras no meio. Teste de integração ampliado. Testes 78/78. |
| 13/12/2026 (66) | Cadastros de **aluno, funcionário e responsável** sem precisar rolar para salvar: janela larga em duas colunas no computador (dados à esquerda; foto, vínculos e dispositivos à direita), contraturno recolhido no botão "+ Contraturno" (abre sozinho se o aluno já tem). Em todos os formulários do admin o título fica fixo, só os campos rolam e o rodapé (Cancelar/Salvar) fica sempre visível; legenda de obrigatórios na linha do título. No celular continua em uma coluna. Conferido no navegador em 1366×768, 1920×1080 e celular. |
| 10/12/2026 (65) | Recados com **data** (F59): no Admin → Recados o formulário traz "Data do recado" (padrão hoje, editável; não aceita data passada nem mais de 365 dias à frente). Aviso aparece no painel só na data escolhida; item para devolver aparece a partir da data e fica até a baixa. Recados futuros ficam em "Agendados" (seção própria, card de resumo, filtro de situação, Excel/PDF com coluna Data). Recados do painel (entrada/portaria) são sempre do dia. Recados antigos recebem a data de criação (migração). Teste de integração novo. Testes 78/78. |
| 10/12/2026 (64) | Desinstaladores completos (sem vestígios), pedindo para digitar REMOVER. **Linux** (`desinstalar.sh`, também na raiz do pacote): serviços, processos, `/opt/sipre` (programa e dados), backups (`/srv/sipre-backup` e a pasta escolhida no admin), `/etc/sipre`, `/usr/local/lib/sipre`, atalhos/início automático/perfil do navegador do painel de cada usuário, ajustes de tela do painel voltam ao padrão (gsettings), login automático (custom.conf de antes restaurado), suspensão/hibernação liberadas, regras ufw do SIPRE, usuário/grupos `sipre`/`sipre-backup`; confere no final. Testado no Ubuntu (WSL): sistema idêntico ao de antes da instalação (usuários, grupos, arquivos em /etc /opt /srv /usr/local e na casa do usuário, alvos de suspensão, custom.conf). **Windows**: Configurações → Aplicativos → SIPRE → Desinstalar (o instalador passa a registrar), `SIPRE-Desinstalador.exe` avulso (instalações antigas) ou `desinstalar.bat`: para o servidor, remove tarefa agendada, firewall, atalhos de todos os usuários (só os que apontam para a instalação), a pasta inteira, backups externos, o registro e o Node.js só se foi instalado pelo SIPRE; recusa pasta que não seja do SIPRE; roda de uma cópia temporária que se apaga. Regra do firewall passa a se chamar "SIPRE". Nome do instalador com data/hora do build (`SIPRE-Instalador-1.0.0-AAAAMMDDhhmm.exe`) para não confundir versões no pendrive. Teste automatizado do desinstalador Windows. Testes 77/77. |
| 10/12/2026 (63) | Atualização garantida no Windows e no Linux. Instalador Windows (.exe) ao atualizar: para **todo** servidor da pasta (supervisor.pid, Node solto ou órfão e a tarefa agendada do serviço), não só o do supervisor.pid — antes um servidor antigo podia seguir no ar com os arquivos novos já copiados; no final confere se o servidor no ar é a versão copiada e avisa em vermelho se não for. O .exe passa a levar o arquivo BUILD. Servidor informa a versão em execução (cabeçalho X-Build); painel e administração abertos recarregam sozinhos quando o servidor volta com outra versão (o admin espera fechar uma janela de cadastro aberta) — antes o painel seguia com o código antigo até um F5. No Windows, enviar .sipre explica que a atualização é pelo .exe. Testado: teste automatizado do instalador Windows (servidor solto com supervisor.pid velho é parado; conferência aprova a versão nova e acusa a antiga) e atualização .sipre no Ubuntu (WSL) a partir da versão instalada em 05/12. Testes 76/76. |
| 10/12/2026 (62) | Correções do teste geral 2 (blocos A e B). Excluir responsável/funcionário não apaga mais o histórico: o registro fica guardado só com o nome (sem documento, telefone, foto e vínculos), some das listas e do leitor e sai de vez com a retenção. Atraso: aluno já retirado no dia não conta no card nem no histórico; relatório de atrasos por aluno usa o atraso de cada aluno (gravado na chegada). Confirmar o mesmo card em dois painéis: vale a primeira (409 na segunda); desfazer card na fila ou inexistente recusado. Aluno: entrada antes da saída (contraturno também). Não desativar o próprio usuário; perfil com permissões inválidas → 400; tipo de funcionário só os conhecidos; cargo até 80 e nome da turma até 60; foto conferida (JPG/PNG de verdade); tolerância só inteiro. Ver alunos: busca sem acento, "Nenhum aluno encontrado" e horário do contraturno; textos longos quebram nas tabelas. Testes 75/75. |
| 10/12/2026 (61) | F63 Modo demonstração (showroom): ligado em Admin → Diagnóstico (desligado por padrão; Verificar sistema avisa quando ligado). No painel, o botão **Limpar demonstração** lista quem passou hoje (responsáveis e funcionários) e apaga as passagens de uma pessoa ou de todas (opção de incluir dias anteriores): cards da fila e Entregues hoje, acessos dos históricos de alunos e funcionários, fotos dos acessos e recados registrados nesses cards; recados conferidos numa passagem apagada voltam a pendente com log. Resolve o aluno aparecer como "já retirado" na volta seguinte do showroom. Acesso apagado não volta ao reler o leitor (corte por pessoa); a passagem seguinte entra como nova. Cadastros não mudam. Teste de integração do cenário completo; manual §3.7 e §7.5. |
| 10/12/2026 (60) | Tolerâncias e horários: removidos os horários de saída por período e por turma; os horários de entrada e saída ficam só no cadastro do aluno e do funcionário. Turmas → "Tolerâncias de horário" com **tolerância do aluno** (entrega e retirada) e **tolerância do funcionário** (entrada e saída), cada uma valendo na entrada e na saída. Migração automática (uma vez, e também ao importar backup): cada aluno sem saída própria recebe no cadastro a saída que valia para ele (turma ou período), e o contraturno sem saída recebe a da turma do contraturno; tolerâncias antigas: a de saída vira a do aluno, a de entrada a do funcionário. Contraturno: saída passa a ser obrigatória (entrada continua opcional). Painel, histórico, relatório de atrasos e frequência dos funcionários revisados. CPF: aluno e responsável não podem ter o mesmo CPF (conferido pelos dígitos, na inclusão e na edição, nos dois cadastros). Turmas: botão **Ver alunos** abre janela com foto, nome e horário dos alunos da turma e, à parte, os do contraturno (com busca quando há muitos). Testes atualizados (72/72); manual e mapa atualizados. |
| 10/12/2026 (59) | Correções do teste geral (bloco B): botão Testar conexão volta a ficar disponível depois do teste; mensagens de rede do leitor em português (não respondeu, recusou, fora da rede, endereço inválido) no lugar de fetch failed/ECONNREFUSED/Invalid URL; endereço do leitor validado (999.1.1.1, ... e -abc- recusados); ações (hora/reiniciar) com leitor desconectado respondem na hora com mensagem clara; vencimento de token inexistente (2099-02-30) recusado; período de turma só Manhã/Tarde/Integral; diferenças grandes em horas e minutos (ex.: 6 h 59 min). Teste F56 deixou de ser intermitente. |
| 10/12/2026 (58) | Correções do teste geral (bloco A): cadastro de responsável/aluno com vínculo inexistente é recusado sem criar nada pela metade; desfazer entrega antiga com o responsável de novo na fila é recusado (não duplica o card); admin no celular sem largura extra (tabelas rolam no próprio quadro, formulário centralizado); usuário sem perfil dá 400 "Selecione um perfil"; quadro de foto vazio sem ícone de imagem quebrada. |
| 10/12/2026 (57) | F62 Contraturno opcional do aluno: turma extra em dias da semana escolhidos, com entrada/saída próprias opcionais (em branco: entrada normal e saída da turma do contraturno). Nesses dias a entrega/retirada e o atraso usam os horários do contraturno e o painel mostra a turma do contraturno fora do horário normal (com a turma principal abaixo); lista de alunos mostra o contraturno, filtros por turma (alunos e histórico) incluem o contraturno, turmas contam alunos no contraturno; excluir a turma limpa o contraturno. Campos obrigatórios marcados com * vermelho em todos os formulários do admin, com a legenda "* obrigatório · os demais campos são opcionais". Manual e mapa atualizados. Testes 68/68. |
| 10/12/2026 (56) | Cargo do funcionário: campo só digitável (removida a lista de sugestões do cadastro). Filtro de cargo do histórico mantido. Manual atualizado. |
| 10/12/2026 (55) | Decisões do QA: desfazer a confirmação de uma retirada volta os recados baixados nela (devolvido, não devolvido, li e conferi, exibido) para pendente, com log da alteração (quando, quem desfez e o que havia) no admin, na busca, no PDF e no Excel; "Entregues hoje" mostra etiqueta Entrada/Saída; Tipo do funcionário novo começa vazio (obrigatório escolher). Item mantido: item registrado num card corrigido de entrega para retirada não bloqueia a saída. Testes 67/67. |
| 10/12/2026 (54) | Correções do teste independente (QA com evidências em C:\sipre-teste\evidencias\2026-12-10). Recados: iguais de irmãos agrupados mesmo criados em momentos diferentes; o painel não apaga mais item depois da entrega confirmada (409); recados só são conferidos/baixados no card de retirada (no de entrega só aparecem, com "conferir na saída"); etiqueta do recado sempre acima do texto. Filtro e sugestões de cargo sem repetir por maiúsculas. Tela "Sem conexão com o servidor" sem barra de rolagem; manual corrigido (foto opcional). |
| 10/12/2026 (53) | Funcionário com **Tipo** (Interno / Prestador de serviço; obrigatório, os já cadastrados viraram internos) e cargo digitável com sugestões dos cargos já usados. Lista de funcionários com coluna e filtro de tipo. Histórico funcionários: filtros **Tipo** e **Cargo** (lista dos cargos cadastrados, sem diferenciar maiúsculas) na frequência e nas passagens; tipo nas tabelas, no Excel e no PDF. Teste F61; MANUAL 4.4. |
| 09/12/2026 (52) | Foto do rosto opcional no cadastro de responsável e funcionário (a escola pode cadastrar sem a foto na hora e completar depois em Editar). Quem está sem foto ganha o selo "Sem foto" e a situação "Aguardando foto" e **não é enviado ao leitor** (nem pelo Reenviar); ao cadastrar a foto, vai sozinho. Saúde do leitor e status: quem está sem foto não conta como pendente; aviso de quantos estão sem foto. Teste F09 ajustado; MANUAL 4.5. |
| 09/12/2026 (51) | Administração instalável como aplicativo (PWA): card **Instalar como aplicativo** abaixo do login do admin. Manifesto em /manifest.webmanifest com o nome da escola da identidade visual, ícones quadrados 192/512 gerados a partir do logo, service worker em /sw.js sem cache (atualizações valem na hora) que mostra "Sem conexão com o servidor" se ele cair. O card só oferece o botão quando o navegador permite (Chrome/Edge em conexão segura); em http na rede e no iPhone/iPad mostra como instalar; some quando aberto como aplicativo. Teste F60; MANUAL 2.6. |
| 09/12/2026 (50) | Fase 10 concluída — Recados e itens para devolver. O recado fica no aluno e aparece no card de qualquer responsável autorizado (pai entrega, avó retira: a avó vê). Painel: observação da entrada com "Conferir na saída", "+ Item para devolver" (remédio, objeto, documento), bloco Recados na saída com Li e conferi / Devolvido / Não devolvido (motivo) e o Entregue bloqueado até conferir; recados iguais de irmãos agrupados; "É uma retirada?/É uma entrega?"; botão Recados (N) com a lista do dia. Admin: aba Recados (permissão `recados`, já no perfil Secretaria) com em aberto agora, novo recado para vários alunos, editar, excluir, dar baixa, histórico com filtros, Excel/PDF e selo "item a devolver" na lista de alunos. Retenção (itens em aberto preservados), redefinição e exclusão do aluno. Teste F59; conferido em navegador nos dois modos. |
| 09/12/2026 (49) | Cores por item do menu do admin (Identidade visual): cada aba com fonte e fundo próprios, normal e ao passar o mouse (também na aba aberta), separados para o modo claro e o escuro (`menuItens`; CSS por `nav button[data-aba]` com variáveis `--mi-*` e `initial` para cair na cor geral sem vazar entre modos). Tabela com alternância de modo, copiar do outro modo, × e Limpar; prévia do menu completo com aviso de contraste por item. Sem cor de mouse, o item mantém a sua cor. Conferido em navegador nos dois modos; teste F23 ampliado. |
| 09/12/2026 (48) | Identidade visual → Menu da administração: cor da fonte das abas e cor ao passar o mouse (também na aba aberta), separadas para o modo claro e o escuro; em branco = cor padrão do tema (`--menu-texto`/`--menu-hover` em /identidade.css, o bloco do escuro sempre emitido para a cor do claro não vazar). Prévia do menu nos dois modos com aviso de pouco contraste; "Restaurar cores padrão" inclui o menu. Conferido em navegador nos dois modos; teste F23 ampliado. |
| 09/12/2026 (47) | Cadastros com campos obrigatórios e CPF do aluno. Aluno: nome, CPF, turma, horário de entrada e de saída (a saída da turma vem sugerida). Responsável: nome, parentesco, CPF e telefone. Funcionário: nome, cargo, documento, telefone e jornada. CPF com máscara no formulário, conferência dos dígitos verificadores no servidor, gravado como 000.000.000-00 e único entre alunos e entre responsáveis. Edição parcial pela API mantém os campos não enviados; cadastros antigos incompletos continuam funcionando e são completados ao editar. Novo teste de validação; demais testes completam os campos automaticamente. |
| 09/12/2026 (46) | Pontualidade com tolerância de entrada e de saída (Turmas → Horários de saída e tolerâncias): antes de previsto − tolerância = adiantado, até previsto + tolerância = no horário, depois = atrasado. Aluno: a passagem do responsável antes do meio entre entrada e saída do aluno é entrega (compara com a entrada), depois é retirada (compara com a saída); gravado na fila (movimento, situação, diferença, previsto). Painel igual, com selos Atrasado/Adiantado/Entrega; entrega pendente não bloqueia a retirada e não conta como "já retirado". Histórico: coluna Horário, cartões Atrasados/Adiantados, filtros Pontualidade e Movimento, Excel/PDF. Funcionário: meio da jornada separa entrada/intervalo/saída (batida única às 17:05 = saída, "sem registro de entrada"). Testes unitários (test/horarios.test.js) e F53/F58 ampliados. SIPRE de teste local na porta 3001. |
| 09/12/2026 (45) | Cadastros sem memória: o navegador não sugere mais nomes, documentos, telefones etc. digitados antes nem preenche senhas salvas fora do login (`public/js/sem-memoria.js` em todas as páginas, inclusive formulários montados depois). Conferido em navegador em todas as abas e formulários "Novo". |
| 07/12/2026 (44) | Usuários criados pelo licenciador deixam de gerar tokens: só administração completa da escola + reset de fábrica (permissão interna `licencas.suporte`, que a escola não concede). Seção renomeada para "Usuários com acesso total"; entram pelo login normal. Teste F45 atualizado. |
| 07/12/2026 (43) | Geradores de tokens (cadastrados no licenciador) passam a ter acesso total ao admin: todas as permissões da escola + gerar tokens + reset de fábrica do leitor; botões "Administração"/"Licenciamento" para ir e voltar. Continuam exclusivos do licenciador: revogar tokens, ver licenças/vencimentos, SMTP, importar backup pelo licenciador, redefinir o banco e cadastrar geradores. Teste F45 atualizado. |
| 07/12/2026 (42) | Horários de entrada e saída no cadastro do aluno (saída própria vale antes da turma no atraso do responsável) e do funcionário (jornada). Histórico separado em duas abas: alunos/responsáveis e funcionários. Frequência diária dos funcionários (1ª passagem = entrada, última = saída; atraso, saída antecipada, sem saída, em expediente), resumo, filtro de ocorrências, Excel/PDF. Teste F58. |
| 06/12/2026 (41) | Tela cheia da janela do SIPRE mais firme: ao abrir, tenta até a janela ganhar foco (o Firefox recusa antes); após Esc/F11, o próximo clique (admin ou painel) volta à tela cheia. |
| 06/12/2026 (40) | Admin em tela cheia como o painel: a tela cheia passa a ser da página inteira (voltar do painel mantém); botão de tela cheia no topo; janela do SIPRE (?cheia=1) entra em tela cheia ao abrir e ao voltar de outra aba (ex.: relatório PDF). |
| 06/12/2026 (39) | Painel de retirada dentro do admin (camada em tela cheia com iframe; frame-ancestors/X-Frame-Options passam a 'self'/SAMEORIGIN). Ubuntu: atalho único SIPRE, Firefox em janela normal com tela cheia automática (sem quiosque, para o admin imprimir/baixar); abrir-painel.sh migra quem tinha dois atalhos. README: link do guia consertado. |
| 06/12/2026 (38) | docs/MANUAL.md: manual do usuário genérico (sem marca), com sumário; mesmo arquivo da main; vai nos pacotes. |
| 05/12/2026 (37) | Branch sipre: docs/GUIA-INSTALACAO.md — passo a passo de instalação no Linux e no Windows, primeiro acesso, licenciamento (emissão, renovação, troca de leitor/computador, revogação, cuidados) e atualizações; fora dos pacotes. |
| 05/12/2026 (36) | Instruções para agentes: seção "Branches e produto SIPRE" no CLAUDE.md (também na main), para qualquer sessão nova saber trabalhar nas duas linhas. |
| 05/12/2026 (35) | Branch sipre: fluxo de uma melhoria documentado passo a passo (docs/BLINDAGEM.md §3) e regra no CLAUDE.md de gerar o .sipre a cada alteração na sipre. |
| 05/12/2026 (34) | Branch sipre: 1º teste na máquina Ubuntu da escola — instalação ok; corrigido "Firefox is already running, but is not responding" (duas aberturas simultâneas do painel): trava flock no abrir-painel.sh e limpeza de trava antiga do perfil; validado no Ubuntu/WSL; pacote de atualização e instalador regenerados. |
| 05/12/2026 (33) | Branch sipre: "ligar sozinho após queda de energia" passa a opcional na documentação (o requisito é: ligou o PC → serviço no ar e painel aberto no Firefox); instaladores regenerados. |
| 05/12/2026 (32) | Branch sipre: licença Ed25519 presa à instalação/leitor (F56), atualização por pacote assinado com volta automática (F57), instalador endurecido, guia de blindagem; validado no Ubuntu/WSL; instaladores regenerados. |
| 05/12/2026 (31) | Branch sipre: instalação no Ubuntu (pacote offline, serviço systemd, atalhos, painel automático em quiosque, login automático) (F55); validado no Ubuntu 22.04/WSL. |
| 05/12/2026 (30) | Branch sipre: marca SIPRE no lugar da Lima e Lima (logo, textos e docs); instalador regenerado. |
| 05/12/2026 (29) | Reset de fábrica (2 versões), saúde do leitor, câmera ao vivo, reenviar todos (F54); correção dos códigos de recusa de foto; catálogo da nova documentação Intelbras; instalador regenerado. |
| 05/12/2026 (28) | Atraso do responsável em relação ao horário de saída da turma (F53): horários por período/turma, selo no painel, histórico e relatório de atrasos; instalador regenerado. |
| 05/12/2026 (27) | Ações do dispositivo: atualizar hora e reiniciar (F52); instalador regenerado. |
| 04/12/2026 (26) | Qualidade e segurança: CSS/JS fora dos HTML, CSP e cabeçalhos, correções da auditoria (push, backup, login, leitor) (F51); instalador regenerado. |
| 04/12/2026 (25) | Redefinir banco de dados no licenciador (F50); instalador regenerado. |
| 29/11/2026 (24) | Logo oficial (11 anos) e verde #38c808; vídeo institucional; instalador regenerado. |
| 29/11/2026 (23) | Paleta e logo Lima e Lima no painel, admin, licenciador e logins (F49); instalador regenerado. |
| 29/11/2026 (22) | E-mail semanal que mantém a chave SMTP do Brevo ativa (F48); destino embutido no instalador; instalador regenerado. |
| 29/11/2026 (21) | Aviso de aluno já retirado hoje (card em cor de alerta, parcial/total, ao vivo); F47; instalador regenerado. |
| 29/11/2026 (20) | Admin sem "Próximo vencimento"/datas de licença; documentação revisada; instalador regenerado. |
| 29/11/2026 (19) | Correção: painel atualiza ao vincular aluno; vínculo também pelo cadastro do aluno; instalador regenerado. |
| 29/11/2026 (18) | Geradores de tokens criados pelo licenciador (só geram tokens); instalador regenerado. |
| 29/11/2026 (17) | Modo escuro (automático/claro/escuro) no painel, admin e licenciador; instalador regenerado. |
| 29/11/2026 (16) | E-mail no cadastro de usuário, "Esqueceu a senha?" por e-mail e configurador SMTP (Brevo) no licenciador; instalador regenerado. |
| 28/11/2026 (15) | Revogação de licenças no licenciador; escola não vê vencimento/datas das licenças; instalador regenerado. |
| 28/11/2026 (14) | Instalador .exe de arquivo único com Node.js embutido (funciona sem internet); versão 1.0.0. Licenciador e backup embutidos (opcional). Som do painel lembrado. |
| 28/11/2026 (13) | Identidade visual Apple com transições discretas em todas as telas; scripts .bat fecham sozinhos e o servidor roda sem janela. |
| 28/11/2026 (12) | Instalação em um passo (`instalar.bat`) e scripts de início/parada para qualquer máquina; correções da validação independente (licenciador, busca, diagnóstico, mapa); limpeza dos cadastros de teste a pedido. |
| 28/11/2026 (11) | Mapa de funcionalidades e aba Diagnóstico (verificação do sistema e execução dos testes pela interface); licenciador com acesso a todas as rotas verificado por teste; busca robusta no Histórico (inclusive por quem entregou). |
| 28/11/2026 (10) | Pendências de desenvolvimento resolvidas: troca obrigatória de senha, serviço do Windows com supervisor, guia de instalação, retenção LGPD explícita nos relatórios, termo de consentimento, senhas dos leitores cifradas, HTTPS local, relógio a cada 6 h, limpeza de código e testes de integração. Restam validações em campo e ações da escola. |
| 28/11/2026 (9) | Cronograma revisado: corrigidas informações desatualizadas (stream attach não é mais usado, limite de 100 KB nas logos, permissões novas) e criada a lista do que falta para finalizar com prioridades e datas. Botão "Executar agora" no backup. |
| 28/11/2026 (8) | Busca e filtro por situação em Dispositivos; abas do admin em linha própria (a aba Backup ficava escondida na rolagem). |
| 28/11/2026 (7) | Licenciador com acesso total; backup criptografado com agendamento e pasta configurável; importação de banco pelo licenciador com senha; mensagens de recusa de foto detalhadas. |
| 28/11/2026 (6) | Dispositivos licenciados por token, vários leitores, funcionários, inativação no leitor, acesso por dispositivo, filtros por leitor e tipo nos relatórios. Leitor real migrado para o cadastro de dispositivos. |
| 28/11/2026 (5) | Usuários e perfis de acesso com login no admin e no painel; registro de quem confirmou cada entrega; tela de login personalizável. |
| 28/11/2026 (4) | Buscas em Alunos, Turmas, Responsáveis e no vínculo de alunos; Histórico com filtros de período e exportação Excel/PDF. |
| 28/11/2026 (3) | Identidade visual configurável e remoção dos emojis. Correções: login visível após entrar; foto do aluno descartada sem aviso (ex.: HEIC). |
| 28/11/2026 (2) | Painel reformulado como fila de retirada com check manual e observação. Firmware não envia reconhecimentos pelo stream → leitura dos registros a cada 1,5 s. Validado com reconhecimento facial real. |
| 28/11/2026 | Análise da documentação; arquitetura; MVP implementado. Validado no leitor real: Digest, informações do equipamento, ajuste do relógio, cadastro e remoção de usuário. |
