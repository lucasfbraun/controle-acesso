# Mapa de funcionalidades

Gerado por `npm run mapa:gerar` a partir de `src/funcionalidades.js`. Cada funcionalidade tem um código (Fxx)
usado no título dos testes automatizados. Para executar os testes: **Admin → Diagnóstico → Executar testes** ou `npm test`.

Total: **65 funcionalidades**, 80 testes.

## Acesso

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F01 | **Login e logout** — Entrada por usuário e senha com sessão por cookie seguro; logout encerra a sessão. | Admin, Painel, Licenciador | `—` | login e logout |
| F02 | **Troca obrigatória de senha** — Senha inicial ou definida por outra pessoa precisa ser trocada; a API bloqueia o restante até a troca. | Primeiro login | `—` | troca obrigatória da senha inicial |
| F03 | **Minha conta** — Troca da própria senha com conferência da senha atual. | Admin → Minha conta | `—` | minha conta: troca da própria senha |
| F04 | **Usuários** — Cadastro, edição, desativação e exclusão de usuários; desativar derruba as sessões. | Admin → Usuários | `usuarios` | usuários, perfis e permissões<br>correções do teste independente (bloco A)<br>correções do teste geral 2 (bloco A) |
| F05 | **Perfis e permissões** — Perfis com permissões; proteção contra remover o último administrador; API bloqueia o que o perfil não pode. | Admin → Usuários | `usuarios` | usuários, perfis e permissões<br>correções do teste geral 2 (bloco A) |
| F06 | **Licenciador com acesso total** — Usuário oculto do fornecedor com todas as permissões da aplicação, inclusive rotas futuras. | /licenciador e Admin | `todas` | licenciador alcança todas as rotas e todos os dados<br>licenciador acessa fotos, logos, SSE e downloads<br>licenciador: troca de login revoga o antigo, backup não ressuscita e não sequestra usuário da escola |
| F60 | **Instalar a administração como aplicativo (PWA)** — Manifesto com o nome da escola (identidade visual) e ícones quadrados; service worker sem cache (atualizações valem na hora) com aviso de servidor fora do ar. O card aparece quando o navegador permite instalar (Chrome/Edge em conexão segura: computador do servidor ou https); fora disso explica como instalar (https, iPhone/iPad). Some quando já aberto como aplicativo. | Tela de login da administração → card Instalar como aplicativo | `—` | admin instalável como aplicativo (PWA): manifesto, ícones, service worker e card no login |
| F42 | **Esqueceu a senha?** — Link de uso único por e-mail, válido por 30 min; resposta igual para quem não existe; limite por IP; e-mail opcional no cadastro de usuário. | Telas de login (admin e painel) → /redefinir-senha | `—` | e-mail do usuário, SMTP do licenciador e "Esqueceu a senha?" |

## Cadastros

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F07 | **Turmas** — Turmas/salas com período (sem horário: os horários ficam no cadastro do aluno). Botão Ver alunos: janela com foto, nome e horário dos alunos da turma e do contraturno. | Admin → Turmas | `cadastros` | turmas<br>correções do teste geral 2 (bloco A) |
| F08 | **Alunos** — Alunos com turma e horários de entrada e saída obrigatórios; CPF opcional (se informado: validado, único e diferente do CPF de qualquer responsável); e foto (até 100 KB). | Admin → Alunos | `cadastros` | alunos com foto e limite de 100 KB<br>campos obrigatórios e CPF<br>CPF do aluno e do responsável não podem ser iguais<br>correções do teste independente (bloco A) |
| F09 | **Responsáveis** — Responsáveis com nome, parentesco, CPF (validado, único) e telefone obrigatórios, foto do rosto, vínculo com alunos e envio aos leitores. | Admin → Responsáveis | `cadastros` | campos obrigatórios e CPF<br>responsáveis com vínculo e termo de consentimento<br>CPF do aluno e do responsável não podem ser iguais<br>correções do teste independente (bloco A)<br>correções do teste geral 2 (bloco B) |
| F10 | **Funcionários** — Pessoas com facial nos leitores que não entram na fila de retirada; nome, cargo, documento, telefone e jornada obrigatórios. | Admin → Funcionários | `cadastros` | campos obrigatórios e CPF<br>funcionários não entram na fila<br>correções do teste geral 2 (bloco A) |
| F11 | **Inativar e reativar pessoas** — Inativo continua no leitor com validade vencida (acesso negado). | Responsáveis / Funcionários | `cadastros` | inativar e acesso por dispositivo |
| F12 | **Acesso por dispositivo** — Pessoa com acesso a todos os leitores ou só aos selecionados. | Cadastro da pessoa | `cadastros` | inativar e acesso por dispositivo |
| F13 | **Limite de 100 KB por imagem** — O servidor recusa imagens acima de 100 KB; o admin comprime antes de enviar. | Fotos, logos, fundo | `cadastros / identidade` | alunos com foto e limite de 100 KB<br>correções do teste geral 2 (bloco A) |
| F34 | **Simular reconhecimento** — Coloca um responsável na fila sem passar pelo leitor, para testar o painel. | Responsáveis → Testar; npm run simular | `cadastros` | fila de retirada, entrega, observação e desfazer |
| F46 | **Vínculo aluno × responsável** — Vínculo pelos dois lados; ao salvar responsável, aluno ou turma, os painéis abertos recebem a fila atualizada na hora. | Admin → Responsáveis (alunos que pode retirar) e Alunos (responsáveis que podem retirar) | `cadastros` | vínculo aluno × responsável pelos dois lados e painel atualizado na hora |
| F61 | **Tipo do funcionário e filtros de tipo e cargo** — Funcionário com tipo obrigatório (Interno ou Prestador de serviço; os já cadastrados viraram internos) e cargo digitável com sugestões dos cargos já usados. Lista com coluna e filtro de tipo; histórico (frequência e passagens) com filtros Tipo e Cargo, tipo nas tabelas, no Excel e no PDF. | Admin → Funcionários · Histórico funcionários | `cadastros / historico` | tipo do funcionário (interno/prestador) e filtros de tipo e cargo no histórico |
| F62 | **Contraturno do aluno e marcação de obrigatórios** — Contraturno opcional: turma extra em dias da semana escolhidos, com saída própria obrigatória e entrada opcional (em branco = a normal). Nesses dias o cálculo de entrega/retirada e atraso usa os horários do contraturno e o painel mostra a turma do contraturno fora do horário normal; filtros por turma incluem o contraturno. Campos obrigatórios marcados com * em todos os formulários. | Admin → Alunos · Painel · Histórico | `cadastros` | contraturno opcional: turma extra em dias da semana, horários do dia, painel e filtros |

## Leitores

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F14 | **Licenças (tokens)** — Token assinado, uso único, 1 licença = 1 dispositivo, com vencimento. O admin mostra só ativa/inativa (sem vencimentos nem datas, nem para o licenciador); vencimentos e datas ficam em /licenciador. | Admin → Dispositivos | `dispositivos` | licenças, tokens e dispositivos<br>escola não vê vencimento; licenciador revoga e desfaz |
| F15 | **Cadastro de dispositivos** — Somente modelos homologados; excluir devolve a licença; senha do leitor cifrada no banco. | Admin → Dispositivos | `dispositivos` | licenças, tokens e dispositivos |
| F16 | **Sincronização de pessoas** — Envio, atualização, inativação e remoção nos leitores, com fila quando o leitor está fora do ar. | Automática | `—` | sincronização: sem leitor ativo, pessoas ficam pendentes<br>tradução dos códigos de recusa de face |
| F17 | **Leitura de reconhecimentos** — Consulta dos registros do leitor a cada 1,5 s e receptor push (/notification). | Automática | `—` | receptor push de eventos (/notification)<br>parser de registros do recordFinder |
| F33 | **Operação dos leitores** — Testar conexão, editar e pausar dispositivo, renovar licença vencida, acertar relógio, buscar eventos no leitor; comunicação HTTP Digest. | Admin → Dispositivos | `dispositivos / leitor` | operação dos leitores<br>digest: resposta igual à do exemplo RFC 2617<br>formatação de data/hora para acerto do relógio<br>erros de rede do leitor em português (com status para chegar à tela) |
| F41 | **Revogação de licenças** — O licenciador revoga um token (completo ou id): o dispositivo para na hora, o token não pode ser reinserido e a revogação sobrevive à importação de backups; pode ser desfeita. | /licenciador → Revogar licenças | `licencas.gerar` | escola não vê vencimento; licenciador revoga e desfaz |
| F54 | **Saúde do leitor, câmera ao vivo, reenviar todos e reset de fábrica** — Saúde: relógio, firmware e recursos liberados, pessoas/faces no aparelho × sistema e alertas; câmera ao vivo (snapshot.cgi, sem gravar); reenviar todos os cadastros; reset de fábrica mantendo usuários (type=1) ou apagando tudo (type=0), só licenciador e usuários com acesso total, com senha e nome digitado. | Admin → Dispositivos → Ações | `leitor` | saúde do leitor, câmera ao vivo, reenviar todos e reset de fábrica (leitor simulado) |
| F52 | **Ações do dispositivo: atualizar hora e reiniciar** — Menu Ações por leitor conectado: atualizar hora (informa a diferença), buscar acessos e reiniciar (magicBox.cgi?action=reboot, com confirmação e situação "Reiniciando…" até o leitor voltar). | Admin → Dispositivos → Ações | `leitor` | operações do dispositivo: atualizar hora e reiniciar (leitor simulado) |

## Painel

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F18 | **Fila de retirada** — Responsável reconhecido entra uma vez na fila, em ordem de chegada, com alunos e turmas. | Painel da TV | `painel.ver` | fila de retirada, entrega, observação e desfazer<br>correções do teste geral 2 (bloco B) |
| F19 | **Confirmar entrega** — Entregue, observação e desfazer, registrando quem confirmou. | Painel da TV | `painel.entregar` | fila de retirada, entrega, observação e desfazer<br>correções do teste independente (bloco A) |
| F20 | **Atualização em tempo real** — Fila e status dos leitores enviados por SSE com reconexão automática. | Painel da TV | `painel.ver` | atualização em tempo real (SSE) |
| F38 | **Som, relógio e tempo de espera** — Aviso sonoro a cada chegada, relógio e contador de espera com cores. | Painel da TV | `painel.ver` | — |
| F59 | **Recados e itens para devolver** — Recado fica no aluno e aparece no card de qualquer responsável autorizado: observação da entrada (opção conferir na saída), itens deixados na entrega (remédio, objeto, documento) e avisos da secretaria. Na saída o Entregue fica bloqueado até Li e conferi / Devolvido / Não devolvido (com motivo); recado com data (padrão hoje, pode agendar até 365 dias; aviso vale só na data, item da data até a baixa; seção Agendados); etiqueta Entrega/Retirada no card com correção Trocar para retirada/entrega; recados do dia no painel; aba Recados com em aberto, baixa, edição, histórico, Excel/PDF e selo na lista de alunos; retenção, redefinição e exclusão do aluno. | Painel (cards e botão Recados) · Admin → Recados | `painel.entregar / recados` | recados do aluno: observação da entrada na saída, itens para devolver e conferência obrigatória<br>data do recado: padrão hoje, agendar para outro dia, validações, painel e histórico |
| F63 | **Modo demonstração (showroom): limpar passagens pelo painel** — Desligado por padrão; ligado em Diagnóstico (avisado no Verificar sistema). No painel, o botão Limpar demonstração apaga as passagens de hoje (ou de todos os dias) de uma pessoa ou de todas: cards da fila, acessos (históricos de alunos e funcionários), fotos dos acessos e recados registrados nesses cards; baixas de recados feitas neles voltam a pendente com log. Acessos apagados não voltam ao reler o leitor. Cadastros não mudam. | Admin → Diagnóstico (ligar) · Painel → Limpar demonstração | `painel.entregar` | modo demonstração: limpar as passagens pelo painel (painel e históricos) |
| F64 | **Acesso negado no painel ("Comparecer à secretaria")** — Passagem negada no leitor (não cadastrado, inativo, sem permissão) aparece acima da fila em vermelho, com foto do leitor, nome, horário, leitor e motivo, até a portaria clicar em Ciente (fica registrado quem). Repetições da mesma pessoa viram um aviso só. | Painel de retirada | `painel.ver / painel.entregar (Ciente)` | — |
| F65 | **Entrega = 1º registro do dia** — O 1º registro do aluno no dia (por qualquer responsável) é a entrega; os seguintes são retiradas. Leitura repetida com o card ainda na fila (até 30 min) não duplica. | Painel de retirada | `—` | — |
| F47 | **Aviso de aluno já retirado hoje** — Aluno pode ter vários responsáveis. Se já foi entregue hoje e outro responsável (ou o mesmo) passa no leitor, o card fica invertido na paleta SIPRE (preto/claro com faixa verde) com "já foi retirado(a) hoje por X às HH:MM"; com vários alunos, só os já retirados ficam marcados. Vale só para o dia; desfazer a entrega remove o aviso. | Painel de retirada | `painel` | aluno com vários responsáveis: painel avisa que já foi retirado hoje<br>retirado só vale para hoje |

## Relatórios

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F21 | **Histórico de retiradas e acessos** — Filtros por período, busca, situação, resultado, leitor e tipo de pessoa. | Admin → Histórico alunos | `historico` | histórico com filtros e exportação |
| F32 | **Busca avançada no histórico** — Sem acentos/maiúsculas, várias palavras, frase entre aspas; por responsável, aluno, turma, documento, observação, leitor e quem entregou; filtros de turma, entregue por, horário e espera. | Admin → Histórico alunos | `historico` | busca avançada no histórico<br>busca: curingas, aspas soltas, limites e validação de filtros |
| F22 | **Exportação Excel e PDF** — Planilha .xlsx nativa (testada) e relatório PDF gerado no navegador (validação manual), respeitando os filtros. | Admin → Histórico alunos | `historico` | histórico com filtros e exportação<br>xlsx: estrutura válida, acentos e escape de XML |
| F58 | **Horários de entrada/saída, tolerâncias e histórico de funcionários** — Horários no cadastro do aluno e do funcionário; tolerância do aluno e do funcionário, cada uma valendo na entrada e na saída (adiantado / no horário / atrasado). Aluno: a passagem do responsável antes do meio entre entrada e saída é entrega (compara com a entrada), depois é retirada (compara com a saída). Funcionário: o meio da jornada separa as batidas (entrada, intervalo, saída). Histórico com filtros Pontualidade e Movimento; frequência com sem entrada/sem saída; Excel/PDF. | Admin → Alunos · Funcionários (tolerância do funcionário) · Turmas (tolerância do aluno) · Histórico funcionários | `historico` | horários de entrada/saída (aluno e funcionário) e histórico de funcionários<br>correções do teste geral 2 (bloco A) |
| F53 | **Atraso do responsável em relação ao horário de saída** — Horário de saída do cadastro do aluno com a tolerância do aluno (a turma não tem horário); o atraso é gravado na chegada, aparece como selo no painel, coluna e filtro no histórico (Excel/PDF) e no relatório de atrasos por responsável e por aluno. | Admin → Turmas (tolerâncias) · Painel · Admin → Histórico | `cadastros` | atraso do responsável em relação ao horário de saída do aluno (tolerância do aluno)<br>correções do teste geral 2 (bloco B) |

## Identidade

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F23 | **Identidade visual** — Nome da escola, logo e cores com contraste automático; cores do menu do admin (geral e por item: fonte e fundo, normal e ao passar o mouse), para o modo claro e o escuro; exportar/importar as cores do menu em JSON para outra instalação. | Admin → Identidade visual | `identidade` | identidade visual e tela de login |
| F24 | **Tela de login personalizada** — Logo, título, mensagem, cor e imagem de fundo do login. | Admin → Identidade visual | `identidade` | identidade visual e tela de login |
| F44 | **Modo escuro** — Automático (segue o sistema), claro ou escuro; lembrado por navegador; sem piscar ao abrir; logos ganham placa clara no escuro. | Botão de tema no cabeçalho (painel, admin e licenciador) | `—` | modo escuro: script de tema no <head> e paleta escura no CSS |
| F49 | **Paleta e logo SIPRE** — Verde da logo (#38c808) em todos os botões (texto escuro) e destaques, links em verde mais fechado, neutros esverdeados e preto da logo no escuro; mantém fonte, raios e estilo Apple. Logo SIPRE nos cabeçalhos e logins (versões para claro e escuro); cores azuis padrão antigas migram sozinhas. | Painel, admin, licenciador e telas de login | `—` | paleta e logo SIPRE no painel, admin e licenciador |

## Backup

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F25 | **Backup criptografado** — Agendado ou "Executar agora"; arquivo cifrado; retenção de cópias. | Admin → Backup | `backup` | backup criptografado e importação pelo licenciador<br>backup: retenção, download, pastas e importação pela pasta |
| F26 | **Importação de banco** — Só com a senha de descriptografia; backup de segurança antes de importar. | /licenciador | `licenciador` | backup criptografado e importação pelo licenciador<br>licenciador: troca de login revoga o antigo, backup não ressuscita e não sequestra usuário da escola |
| F36 | **Download, pastas e importação pela pasta** — Baixar backup, navegar e verificar pastas do servidor, retenção de cópias e importação de um backup da pasta configurada. | Admin → Backup; /licenciador | `backup / licenciador` | backup: retenção, download, pastas e importação pela pasta |

## LGPD

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F27 | **Retenção de dados** — Eliminação automática do histórico antigo; política exibida nos relatórios. | Admin → Backup | `backup` | retenção de dados (LGPD) e aviso nos relatórios<br>retenção nos relatórios e fotos de eventos |
| F28 | **Termo de consentimento** — Registro da data do termo; selo "Sem termo" nos cadastros sem consentimento. | Cadastro da pessoa | `cadastros` | responsáveis com vínculo e termo de consentimento |
| F29 | **Fotos protegidas** — Fotos de pessoas só são servidas a usuários logados. | Todas as telas | `—` | fotos só para usuários logados |
| F37 | **Fotos de eventos** — Fotos registradas pelos leitores: acesso só com login e eliminação após o prazo de retenção. | Automática | `—` | retenção nos relatórios e fotos de eventos |

## Sistema

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F30 | **Diagnóstico e testes** — Verificação do ambiente e execução dos testes automatizados pela interface. | Admin → Diagnóstico | `diagnostico` | parser TAP: subtestes, erros de várias linhas, SKIP, TODO e IDs só entre colchetes<br>diagnóstico: mapa de funcionalidades e verificação do sistema |
| F31 | **Licenciador: geração de tokens** — Tokens com quantidade, vencimento e cliente; histórico dos gerados. | /licenciador | `licenciador` | licenças, tokens e dispositivos |
| F35 | **Barra de status** — Leitores conectados, painéis abertos e pessoas pendentes de sincronização. | Topo do admin e do painel | `—` | barra de status |
| F39 | **Início automático e supervisor** — Supervisor reinicia o servidor se cair e impede duas cópias; atalhos de inicialização e serviço do Windows. | iniciar-servidor.bat, atalhos, serviço do Windows | `—` | supervisor: uma cópia por instalação e reinício automático |
| F43 | **E-mail (SMTP / Brevo)** — Configuração SMTP com padrões do Brevo (smtp-relay.brevo.com, 587 STARTTLS / 465 SSL), chave cifrada e envio de teste. | /licenciador → E-mail (SMTP) | `licencas.gerar` | e-mail do usuário, SMTP do licenciador e "Esqueceu a senha?" |
| F57 | **Atualização por pacote assinado** — Pacote .sipre assinado (Ed25519) pelo fornecedor; recusa outra chave, adulteração e versão igual/antiga; no Linux, aplicador root confere de novo, troca o programa, mantém dados/config e restaura a versão anterior se o servidor não voltar. | Admin → Diagnóstico → Atualizar sistema (npm run atualizacao:gerar) | `diagnostico` | pacote de atualização: só o fornecedor assina; adulteração e caminhos perigosos são recusados<br>aplicar: troca o programa, mantém dados/config; volta sozinho se o servidor não subir; recusa pacote velho<br>instalador Windows: para servidor órfão da pasta e confere a versão em execução<br>desinstalador Windows: remove tudo da instalação SIPRE e recusa outras pastas<br>atualização: rota confere a assinatura antes de aceitar o pacote |
| F55 | **Instalação no Ubuntu (Linux)** — Pacote offline com Node.js embutido: serviço systemd (sobe ao ligar, reinicia se cair, usuário sem privilégios), atalhos de Administração e Painel na Área de Trabalho, painel em tela cheia ao entrar, login automático opcional, sem suspensão; atualização mantém dados. | npm run instalador:linux → SIPRE-Linux-<versão>.tar.gz → sudo bash instalar.sh | `—` | instalador Linux: serviço systemd, atalhos, painel automático e permissões |
| F40 | **HTTPS na rede local** — Certificado para a rede local (webcam em outros computadores); a verificação do sistema confirma se está ativo. | npm run https:configurar | `—` | — |

## Licenciador

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F45 | **Usuários com acesso total** — O licenciador cria usuários ocultos com acesso total à administração da escola (todas as funcionalidades, inclusive reset de fábrica do leitor). Não geram tokens nem acessam o licenciamento; não aparecem na lista de usuários da escola. Ativar, inativar, nova senha e excluir. | /licenciador → Usuários com acesso total | `licencas.gerar` | usuários de acesso total: administração completa da escola, sem gerar tokens |
| F50 | **Redefinir banco de dados** — Apaga usuários da escola, perfis personalizados, turmas, alunos, responsáveis, funcionários, vínculos, fotos e histórico; recria o admin inicial (troca obrigatória). Mantém licenciador, geradores, licenças/tokens, revogações, identidade, e-mail, backup e retenção (dispositivos opcionalmente). Senha do licenciador + frase REDEFINIR, backup de segurança antes, remoção nos leitores conectados. | Licenciador → Redefinir banco de dados | `licenciador` | licenciador redefine o banco de dados (escola volta ao estado de instalação nova) |
| F48 | **E-mail semanal que mantém a chave SMTP ativa** — O Brevo apaga chaves SMTP sem uso por 90 dias: com o SMTP configurado e um destino definido, envia 1 e-mail por semana (nova tentativa em 6 h se falhar); mostra último/próximo envio e erro; botão Enviar agora. Destino padrão em config.json → email.manterAtivaPara, embutido no instalador. | Licenciador → E-mail (SMTP) | `licenciador` | e-mail semanal mantém a chave SMTP do Brevo ativa |

## Licenciamento

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F56 | **Licença Ed25519 amarrada à instalação e ao leitor** — Escola tem só a chave pública (confere, não gera); tokens CA2 assinados com a chave privada do fornecedor, opcionalmente presos ao código da instalação (machine-id) e à série do leitor; legado CA1 só com segredo. | Admin → Dispositivos → Inserir token; /licenciador; npm run licenca:token | `licencas.gerar` | licença Ed25519 amarrada à instalação e à série do leitor<br>tokens Ed25519: só a chave privada gera, a pública confere<br>legado CA1 só com segredo; códigos de instalação e série |

## Segurança

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F51 | **CSP e endurecimento** — Sem JavaScript inline (CSS/JS em public/css e public/js); CSP script-src self e cabeçalhos de segurança; limite de tentativas de login; push só de leitores cadastrados; teste de leitor não envia senha a outro IP; backup só em disco local, nomes validados e sem acessos de licenciamento; erros internos genéricos. | Todas as páginas e a API | `—` | backup forjado não concede acesso de licenciamento<br>segurança: CSP, sem script inline, URL malformada, push, login e leitor |
