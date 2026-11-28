# Mapa de funcionalidades

Gerado por `npm run mapa:gerar` a partir de `src/funcionalidades.js`. Cada funcionalidade tem um código (Fxx)
usado no título dos testes automatizados. Para executar os testes: **Admin → Diagnóstico → Executar testes** ou `npm test`.

Total: **32 funcionalidades**, 27 testes.

## Acesso

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F01 | **Login e logout** — Entrada por usuário e senha com sessão por cookie seguro; logout encerra a sessão. | Admin, Painel, Licenciador | `—` | login e logout |
| F02 | **Troca obrigatória de senha** — Senha inicial ou definida por outra pessoa precisa ser trocada; a API bloqueia o restante até a troca. | Primeiro login | `—` | troca obrigatória da senha inicial |
| F03 | **Minha conta** — Troca da própria senha com conferência da senha atual. | Admin → Minha conta | `—` | minha conta: troca da própria senha |
| F04 | **Usuários** — Cadastro, edição, desativação e exclusão de usuários; desativar derruba as sessões. | Admin → Usuários | `usuarios` | usuários, perfis e permissões |
| F05 | **Perfis e permissões** — Perfis com permissões; proteção contra remover o último administrador; API bloqueia o que o perfil não pode. | Admin → Usuários | `usuarios` | usuários, perfis e permissões |
| F06 | **Licenciador com acesso total** — Usuário oculto do fornecedor com todas as permissões da aplicação, inclusive rotas futuras. | /licenciador e Admin | `todas` | licenciador alcança todas as rotas e todos os dados |

## Cadastros

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F07 | **Turmas** — Turmas/salas com período. | Admin → Turmas | `cadastros` | turmas |
| F08 | **Alunos** — Alunos com turma e foto (até 100 KB). | Admin → Alunos | `cadastros` | alunos com foto e limite de 100 KB |
| F09 | **Responsáveis** — Responsáveis com foto do rosto, parentesco, vínculo com alunos e envio aos leitores. | Admin → Responsáveis | `cadastros` | responsáveis com vínculo e termo de consentimento<br>tradução dos códigos de recusa de face |
| F10 | **Funcionários** — Pessoas com facial nos leitores que não entram na fila de retirada. | Admin → Funcionários | `cadastros` | funcionários não entram na fila |
| F11 | **Inativar e reativar pessoas** — Inativo continua no leitor com validade vencida (acesso negado). | Responsáveis / Funcionários | `cadastros` | inativar e acesso por dispositivo |
| F12 | **Acesso por dispositivo** — Pessoa com acesso a todos os leitores ou só aos selecionados. | Cadastro da pessoa | `cadastros` | inativar e acesso por dispositivo |
| F13 | **Limite de 100 KB por imagem** — O servidor recusa imagens acima de 100 KB; o admin comprime antes de enviar. | Fotos, logos, fundo | `cadastros / identidade` | alunos com foto e limite de 100 KB |

## Leitores

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F14 | **Licenças (tokens)** — Token assinado, uso único, 1 licença = 1 dispositivo, com vencimento. | Admin → Dispositivos | `dispositivos` | licenças, tokens e dispositivos |
| F15 | **Cadastro de dispositivos** — Somente modelos homologados; excluir devolve a licença; senha do leitor cifrada no banco. | Admin → Dispositivos | `dispositivos` | licenças, tokens e dispositivos<br>digest: resposta igual à do exemplo RFC 2617 |
| F16 | **Sincronização de pessoas** — Envio, atualização, inativação e remoção nos leitores, com fila quando o leitor está fora do ar. | Automática | `—` | sincronização: sem leitor ativo, pessoas ficam pendentes<br>formatação de data/hora para acerto do relógio |
| F17 | **Leitura de reconhecimentos** — Consulta dos registros do leitor a cada 1,5 s e receptor push (/notification). | Automática | `—` | receptor push de eventos (/notification)<br>parser de registros do recordFinder |

## Painel

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F18 | **Fila de retirada** — Responsável reconhecido entra uma vez na fila, em ordem de chegada, com alunos e turmas. | Painel da TV | `painel.ver` | fila de retirada, entrega, observação e desfazer |
| F19 | **Confirmar entrega** — Entregue, observação e desfazer, registrando quem confirmou. | Painel da TV | `painel.entregar` | fila de retirada, entrega, observação e desfazer |
| F20 | **Atualização em tempo real** — Fila e status dos leitores enviados por SSE com reconexão automática. | Painel da TV | `painel.ver` | atualização em tempo real (SSE) |

## Relatórios

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F21 | **Histórico de retiradas e acessos** — Filtros por período, busca, situação, resultado, leitor e tipo de pessoa. | Admin → Histórico | `historico` | histórico com filtros e exportação |
| F32 | **Busca avançada no histórico** — Sem acentos/maiúsculas, várias palavras, frase entre aspas; por responsável, aluno, turma, documento, observação, leitor e quem entregou; filtros de turma, entregue por, horário e espera. | Admin → Histórico | `historico` | busca avançada no histórico |
| F22 | **Exportação Excel e PDF** — Planilha .xlsx nativa e relatório PDF, respeitando os filtros. | Admin → Histórico | `historico` | histórico com filtros e exportação<br>xlsx: estrutura válida, acentos e escape de XML |

## Identidade

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F23 | **Identidade visual** — Nome da escola, logo e cores com contraste automático. | Admin → Identidade visual | `identidade` | identidade visual e tela de login |
| F24 | **Tela de login personalizada** — Logo, título, mensagem, cor e imagem de fundo do login. | Admin → Identidade visual | `identidade` | identidade visual e tela de login |

## Backup

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F25 | **Backup criptografado** — Agendado ou "Executar agora"; arquivo cifrado; retenção de cópias. | Admin → Backup | `backup` | backup criptografado e importação pelo licenciador |
| F26 | **Importação de banco** — Só com a senha de descriptografia; backup de segurança antes de importar. | /licenciador | `licenciador` | backup criptografado e importação pelo licenciador |

## LGPD

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F27 | **Retenção de dados** — Eliminação automática do histórico antigo; política exibida nos relatórios. | Admin → Backup | `backup` | retenção de dados (LGPD) e aviso nos relatórios |
| F28 | **Termo de consentimento** — Registro da data do termo; selo "Sem termo" nos cadastros sem consentimento. | Cadastro da pessoa | `cadastros` | responsáveis com vínculo e termo de consentimento |
| F29 | **Fotos protegidas** — Fotos de pessoas só são servidas a usuários logados. | Todas as telas | `—` | fotos só para usuários logados |

## Sistema

| Código | Funcionalidade | Onde | Permissão | Testes |
|---|---|---|---|---|
| F30 | **Diagnóstico e testes** — Verificação do ambiente e execução dos testes automatizados pela interface. | Admin → Diagnóstico | `diagnostico` | diagnóstico: mapa de funcionalidades e verificação do sistema |
| F31 | **Licenciador: geração de tokens** — Tokens com quantidade, vencimento e cliente; histórico dos gerados. | /licenciador | `licenciador` | licenças, tokens e dispositivos |
