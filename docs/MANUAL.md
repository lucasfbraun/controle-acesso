# Manual do Usuário — Sistema de Retirada Escolar com Reconhecimento Facial

Este manual explica como usar o sistema no dia a dia da escola: o painel de retirada, os cadastros, os leitores faciais, os relatórios e as rotinas de segurança.

---

## Sumário

1. [Visão geral](#1-visão-geral)
   1. [Como funciona](#11-como-funciona)
   2. [Partes do sistema](#12-partes-do-sistema)
   3. [Perfis de acesso](#13-perfis-de-acesso)
2. [Primeiros passos](#2-primeiros-passos)
   1. [Entrar no sistema](#21-entrar-no-sistema)
   2. [Primeiro acesso e troca de senha](#22-primeiro-acesso-e-troca-de-senha)
   3. [Esqueci minha senha](#23-esqueci-minha-senha)
   4. [Tema claro e escuro](#24-tema-claro-e-escuro)
   5. [Configuração inicial recomendada](#25-configuração-inicial-recomendada)
   6. [Instalar como aplicativo](#26-instalar-como-aplicativo)
3. [Painel de retirada](#3-painel-de-retirada)
   1. [A tela do painel](#31-a-tela-do-painel)
   2. [Confirmar uma entrega](#32-confirmar-uma-entrega)
   3. [Observações e desfazer](#33-observações-e-desfazer)
   4. [Avisos especiais](#34-avisos-especiais)
   5. [Som e tela cheia](#35-som-e-tela-cheia)
   6. [Recados e itens para devolver](#36-recados-e-itens-para-devolver)
   7. [Modo demonstração (showroom)](#37-modo-demonstração-showroom)
4. [Cadastros](#4-cadastros)
   1. [Turmas e tolerâncias de horário](#41-turmas-e-tolerâncias-de-horário)
   2. [Alunos](#42-alunos)
   3. [Responsáveis](#43-responsáveis)
   4. [Funcionários](#44-funcionários)
   5. [Fotos: como tirar uma boa foto](#45-fotos-como-tirar-uma-boa-foto)
   6. [Inativar, reativar e excluir](#46-inativar-reativar-e-excluir)
   7. [Termo de consentimento (LGPD)](#47-termo-de-consentimento-lgpd)
   8. [Recados da secretaria](#48-recados-da-secretaria)
5. [Leitores faciais (Dispositivos)](#5-leitores-faciais-dispositivos)
   1. [Licenças](#51-licenças)
   2. [Cadastrar um leitor](#52-cadastrar-um-leitor)
   3. [Situação do leitor](#53-situação-do-leitor)
   4. [Ações do leitor](#54-ações-do-leitor)
   5. [Envio dos cadastros ao leitor](#55-envio-dos-cadastros-ao-leitor)
6. [Histórico e relatórios](#6-histórico-e-relatórios)
   1. [Histórico de alunos: retiradas e acessos](#61-histórico-de-alunos-retiradas-e-acessos)
   2. [Busca e filtros](#62-busca-e-filtros)
   3. [Pontualidade e atrasos dos responsáveis](#63-pontualidade-e-atrasos-dos-responsáveis)
   4. [Histórico de funcionários: frequência](#64-histórico-de-funcionários-frequência)
   5. [Exportar para Excel e PDF](#65-exportar-para-excel-e-pdf)
7. [Administração](#7-administração)
   1. [Usuários e perfis](#71-usuários-e-perfis)
   2. [Identidade visual](#72-identidade-visual)
   3. [Backup](#73-backup)
   4. [Retenção de dados](#74-retenção-de-dados)
   5. [Diagnóstico](#75-diagnóstico)
   6. [Atualização do sistema](#76-atualização-do-sistema)
8. [Boas práticas de segurança e privacidade](#8-boas-práticas-de-segurança-e-privacidade)
9. [Problemas comuns](#9-problemas-comuns)
10. [Glossário](#10-glossário)

---

## 1. Visão geral

### 1.1 Como funciona

1. O responsável chega à escola e passa pelo **leitor facial**.
2. O leitor reconhece o rosto e o sistema coloca o responsável na **fila de retirada**, mostrando quais alunos ele pode buscar e de quais turmas.
3. A equipe da portaria vê a fila no **painel** (normalmente numa TV ou monitor) e chama os alunos.
4. Ao entregar, a equipe clica em **Entregue**. Fica registrado quem entregou, quando e a quem.

Tudo funciona na rede interna da escola, sem depender de internet.

### 1.2 Partes do sistema

| Parte | Para quê | Quem usa |
|---|---|---|
| **Painel de retirada** | Fila de responsáveis aguardando, em tempo real (abre de dentro da administração, em tela cheia) | Portaria |
| **Administração** | Cadastros, leitores, histórico, relatórios, usuários, backup | Secretaria e administração |
| **Leitor facial** | Reconhece o rosto dos responsáveis e funcionários | Responsáveis (passam pelo leitor) |

A administração e o painel são abertos pelo navegador (atalho na Área de Trabalho do computador da escola, ou pelo endereço informado na instalação, de qualquer computador da rede). O painel fica **dentro da administração**: botão **Painel de retirada** no topo para abrir a fila em tela cheia e botão **Administração** no painel para voltar.

### 1.3 Perfis de acesso

Cada pessoa da equipe deve ter **o seu próprio usuário**. O que ela pode fazer depende do perfil:

| Perfil | Pode |
|---|---|
| **Portaria** | Ver a fila e confirmar entregas |
| **Secretaria** | O da portaria + cadastros (turmas, alunos, responsáveis, funcionários) + histórico e relatórios |
| **Administrador** | Tudo: leitores, usuários, identidade visual, backup e diagnóstico |

Perfis personalizados podem ser criados em **Usuários** (seção [7.1](#71-usuários-e-perfis)).

---

## 2. Primeiros passos

### 2.1 Entrar no sistema

1. Abra o sistema pelo atalho (ou pelo endereço da instalação).
2. Informe **usuário** e **senha** e clique em **Entrar**.
3. Para sair, use o botão **Sair** no canto superior direito.

### 2.2 Primeiro acesso e troca de senha

- No primeiro acesso (e sempre que outra pessoa definir a sua senha), o sistema **exige uma senha nova** antes de liberar o restante.
- Para trocar a sua senha a qualquer momento: clique no seu nome no topo → **Minha conta**.

### 2.3 Esqueci minha senha

Na tela de entrada, clique em **Esqueceu a senha?** e informe o usuário ou e-mail. Se o seu usuário tiver e-mail cadastrado, chega um link válido por **30 minutos**, de uso único. Sem e-mail cadastrado, peça a um administrador para definir uma senha nova.

> A opção só aparece se o envio de e-mail estiver configurado na instalação.

### 2.4 Tema claro e escuro

O botão de tema (meio círculo, no topo) alterna entre **automático** (segue o computador), **claro** e **escuro**. A escolha fica guardada naquele navegador.

### 2.5 Configuração inicial recomendada

Na primeira vez, faça nesta ordem:

1. **Troque a senha** do usuário administrador.
2. **Dispositivos:** insira a licença e cadastre o leitor (seção [5](#5-leitores-faciais-dispositivos)).
3. **Identidade visual:** nome da escola, logo e cores.
4. **Usuários:** um usuário para cada pessoa da equipe.
5. **Turmas → Alunos → Responsáveis** (nessa ordem).
6. **Backup:** ative o backup automático e faça um teste.

### 2.6 Instalar como aplicativo

Na tela de login da administração aparece o card **Instalar como aplicativo** quando o navegador permite. Clique em **Instalar**: a administração ganha um atalho na área de trabalho e no menu Iniciar e abre em janela própria, sem barra de endereço.

- Funciona no **Chrome** e no **Edge**. O navegador só permite instalar em conexão segura: no **computador do servidor** ou pelo endereço **https://** da escola. Em outros computadores, pelo endereço http comum, o card explica isso em vez de mostrar o botão.
- **iPhone/iPad:** no Safari, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
- O aplicativo usa sempre a versão do servidor: depois de uma atualização do sistema, não é preciso reinstalar. Se o servidor estiver desligado, aparece o aviso **Sem conexão com o servidor**.
- Para remover: no aplicativo aberto, menu **⋯** → **Desinstalar**.

---

## 3. Painel de retirada

### 3.1 A tela do painel

- **Fila (centro):** cada cartão é um responsável que passou pelo leitor, em **ordem de chegada**, com foto, nome, parentesco, horário de chegada e os **alunos** que ele pode retirar (com a turma).
- **Contador:** quantos estão aguardando.
- **Tempo de espera:** fica em destaque conforme a espera aumenta.
- **Entregues hoje (lateral):** as entregas do dia, com o horário e quem confirmou.
- **Topo:** situação do servidor e dos leitores, usuário logado, botão **Administração** (volta para a administração) e relógio.

**Abrir o painel:** na administração, clique em **Painel de retirada** (topo da tela). A fila abre em tela cheia. Para voltar, clique em **Administração** no painel. No computador da escola, o sistema já liga com o painel aberto.

A fila se atualiza sozinha, em tempo real, em todos os painéis abertos.

### 3.2 Confirmar uma entrega

1. Chame o(s) aluno(s) mostrados no cartão.
2. Ao entregar, clique em **Entregue**.
3. O cartão sai da fila e vai para **Entregues hoje**, com o seu nome como responsável pela confirmação.

> Um responsável que passa várias vezes pelo leitor entra **uma vez só** na fila.

### 3.3 Observações e desfazer

- **Observação:** escreva no campo do cartão (ex.: "levou também o irmão", "autorizado por telefone"). Fica gravada no histórico. Num cartão de **entrega**, a observação também vira **recado do aluno** e aparece na saída (ver 3.6).
- **Desfazer:** em **Entregues hoje**, clique no botão de voltar ao lado da entrega e confirme. O responsável volta para a fila.
- **Dois painéis:** se duas pessoas confirmarem o mesmo cartão ao mesmo tempo, vale a primeira confirmação; a segunda recebe o aviso "Este card já foi confirmado por ...".

### 3.4 Avisos especiais

| Aviso | Significado | O que fazer |
|---|---|---|
| **"Já foi retirado(a) hoje por … às …"** (cartão destacado) | O aluno já foi entregue hoje a outro responsável (ou ao mesmo) | Confira antes de chamar. Se **todos** os alunos já foram retirados, o botão vira **Ciente** e só tira o cartão da fila |
| Alunos marcados no cartão (parcial) | Alguns alunos do responsável já foram retirados | Entregue só os alunos **não marcados** |
| **Faixa vermelha "ATRASADO N min"** (card com borda vermelha, que chacoalha ao chegar e pulsa enquanto espera) | O responsável chegou depois do horário do aluno, além da tolerância — vale para a entrada e para a saída | Apenas informativo (não bloqueia); fica registrado no histórico |
| **Faixa vermelha "ADIANTADO N min"** (mesmo destaque) | Chegou antes do horário do aluno, além da tolerância — na entrada ou na saída (saída antecipada) | Confira se é mesmo uma saída antecipada (ou use "Trocar para entrega"); fica registrado no histórico |
| **"Entrega"** · "Veio entregar" | É o **1º registro do aluno no dia**: o responsável trouxe o aluno | Confirme com **Entregue** como sempre; não conta como retirada |
| **Aviso vermelho "ACESSO NEGADO · Comparecer à secretaria"** (acima da fila, chacoalha e pulsa) | O leitor negou o acesso: pessoa não cadastrada, cadastro inativo/vencido ou sem permissão. Mostra a foto tirada pelo leitor, o nome (se cadastrado), o horário, o leitor e o motivo | Oriente a pessoa a ir à secretaria e clique em **Ciente** (o aviso sai do painel e fica registrado quem deu ciência). Avisos repetidos da mesma pessoa viram um só |
| **"Confira os recados"** (botão bloqueado) | O aluno tem recado ou item para devolver que exige conferência | Leia, marque **Li e conferi** ou **Devolvido/Não devolvido**; o botão **Entregue** libera sozinho (ver 3.6) |
| **"Nenhum aluno vinculado"** | O responsável não tem alunos ligados ao cadastro | Verifique o cadastro com a secretaria |

### 3.5 Som e tela cheia

- Clique em **Ativar som** uma vez: a cada chegada toca um aviso. Depois disso, o som fica lembrado naquele navegador.
- **Tela cheia:** o painel aberto pela administração já entra em tela cheia, e a administração continua em tela cheia ao voltar. Se sair dela (tecla **Esc** ou **F11**), no computador da escola basta clicar na tela que ela volta; em outros computadores, use o botão de **tela cheia** no topo da administração (ao lado do botão de tema).

### 3.6 Recados e itens para devolver

O recado fica no **aluno**, não no responsável: se o pai trouxe o aluno de manhã e a avó vem buscá-lo, o recado aparece no cartão da avó (e de qualquer outro responsável autorizado).

**Na entrega (manhã)** — cartão marcado **Entrega**:
- **Observação da entrada:** o que for escrito no campo aparece na saída. Marque **Conferir na saída** quando o porteiro da saída precisar confirmar que leu (ex.: "teve febre à noite, ligar se piorar").
- **+ Item para devolver:** registre remédio, objeto ou documento deixado pelo responsável (ex.: "Dipirona gotas, dar às 10h"). Com irmãos no cartão, marque de qual aluno é. Registrou por engano? Use **Remover** no próprio cartão.
- O que foi registrado aparece no cartão em **Registrado nesta entrega (aparece na saída)**.

**Na saída (retirada)** — o cartão mostra o bloco **Recados**:
- **Item para devolver:** entregue o item e clique **Devolvido**. Se não for devolvido (ex.: o responsável pediu para deixar na escola), clique **Não devolvido** e informe o motivo; o item fica registrado no histórico.
- **Aviso com conferência:** leia e marque **Li e conferi**.
- **Aviso sem conferência:** só aparece; ao entregar o aluno fica registrado como **exibido na saída**.
- Enquanto houver algo para conferir, o botão mostra **Confira os recados** e fica bloqueado. Recados iguais de irmãos aparecem numa linha só (uma conferência vale para todos).

**Data do recado:** no Admin → Recados, o formulário traz o campo **Data**, já preenchido com o dia de hoje e que pode ser alterado (até 365 dias à frente; não aceita datas passadas). Avisos aparecem no painel **somente na data escolhida**; itens para devolver aparecem **a partir da data escolhida** e ficam em aberto até a baixa (inclusive nos dias seguintes). Recados com data futura ficam na seção **Agendados** e aparecem no painel sozinhos quando chega o dia. Recados registrados no painel (entrada/portaria) são sempre do dia.

**No histórico:** os itens e recados de cada passagem também aparecem no **Admin → Histórico alunos**, na coluna **Recados/itens** (tela, Excel e PDF): na linha da entrada, o que foi deixado (ex.: "Helena · Objeto: Casaco azul"); na linha da saída, o que foi conferido ou devolvido (ex.: "Helena · Objeto: Casaco azul — devolvido"). A busca do histórico também encontra pelo texto do item.

**Entrega ou retirada errada?** O sistema decide pela ordem do dia: o **1º registro do aluno no dia** (por qualquer responsável) é a **entrega**; tudo depois é **retirada**. O cartão mostra a etiqueta **Entrega** ou **Retirada**; se o responsável veio buscar o aluno mais cedo, clique **Trocar para retirada** ao lado dela; se veio entregar atrasado, **Trocar para entrega**. Só é preciso quando a classificação estiver errada. Os recados passam a ser conferidos nesse cartão.

**Recados do dia:** o botão **Recados (N)** no topo do painel lista o que está em aberto e o que já foi resolvido hoje (só leitura).

---

### 3.7 Modo demonstração (showroom)

Para equipamento de **demonstração** (feira, showroom), em que as mesmas pessoas passam no leitor várias vezes ao longo do dia. Sem limpar, na segunda volta o painel mostra que o aluno **já foi retirado** e o histórico acumula as passagens de teste.

1. Em **Administração → Diagnóstico → Modo demonstração**, clique em **Ligar** (só quem tem a permissão Diagnóstico).
2. O painel passa a mostrar o botão **Limpar demonstração** no topo (para quem pode confirmar entregas).
3. O botão abre a lista de quem passou hoje (responsáveis e funcionários). Use **Limpar** numa pessoa ou **Limpar tudo**. Marque **Incluir os dias anteriores** para apagar também as passagens de outros dias.

A limpeza apaga as passagens do painel (fila e Entregues hoje), do **Histórico alunos** e do **Histórico funcionários**, as fotos desses acessos e os recados registrados nesses cards; um recado que tinha sido conferido numa passagem apagada volta a ficar pendente (com registro). **Cadastros, fotos das pessoas e vínculos não mudam**, e a pessoa continua cadastrada no leitor. Um acesso apagado não volta quando o sistema relê o leitor; a próxima passagem entra normalmente, como se fosse a primeira.

> **Na escola, deixe desligado.** O que é apagado não volta (só restaurando um backup). Enquanto estiver ligado, **Verificar sistema** mostra o aviso "Modo demonstração".

## 4. Cadastros

> Permissão necessária: **cadastros** (perfis Secretaria e Administrador).

### 4.1 Turmas e tolerâncias de horário

**Turmas → Nova turma:** nome (ex.: "3º ano B") e período (**Manhã**, **Tarde** ou **Integral**). A turma não tem horário: os horários de entrada e saída ficam no cadastro de cada aluno (seção [4.2](#42-alunos)).

**Ver alunos:** na lista de turmas, o botão **Ver alunos** abre uma janela com a foto, o nome e o horário de cada aluno da turma (e, à parte, os que estão nela só no contraturno). Com muitos alunos, aparece uma busca por nome.

**Tolerâncias de horário** (em minutos, de 0 a 120), cada uma no topo da sua tela:

- **Tolerância do aluno** (topo da tela **Turmas**) — vale para a entrega (entrada) e a retirada (saída) do aluno, comparadas com os horários do cadastro do aluno;
- **Tolerância do funcionário** (topo da tela **Funcionários**) — vale para a entrada e a saída do funcionário, comparadas com a jornada do cadastro dele.

**Como a tolerância funciona** (igual na entrada e na saída): com horário 07:30 e tolerância de 10 min,

| Chegada | Situação |
|---|---|
| antes de 07:20 | **Adiantado** |
| de 07:20 a 07:40 | **No horário** |
| depois de 07:40 | **Atrasado** |

Ao atualizar de uma versão anterior, que tinha horário de saída por período/turma, cada aluno sem horário de saída próprio recebeu no cadastro o horário que valia para ele; as tolerâncias antigas passaram a valer assim: a de saída virou a do aluno e a de entrada, a do funcionário.

### 4.2 Alunos

**Alunos → Novo aluno:** **nome**, **turma**, **horário de entrada** e **horário de saída** (obrigatórios), **CPF** e foto (opcionais) e os **responsáveis que podem retirá-lo**. O vínculo também pode ser feito pelo cadastro do responsável — os dois lados ficam sempre iguais.

**Horários do aluno:** a entrada precisa ser **antes** da saída (no contraturno também). A entrada e a saída informadas aqui são as usadas no painel, no histórico e no relatório de atrasos (não existe mais horário da turma). A coluna **Horário** da lista mostra a entrada e a saída.

**CPF (opcional):** pode ficar em branco. Se informado, pode ser digitado com ou sem pontos (o campo formata sozinho como 000.000.000-00); o sistema confere os dígitos verificadores e não aceita o mesmo CPF em dois alunos, nem um aluno com o CPF de um responsável (e vice-versa). Ao editar, apagar o CPF também é permitido.

**Como o sistema usa esses horários:** o aluno não passa no leitor; quem passa é o responsável vinculado. Quando ele passa:

- O **1º registro do aluno no dia** (de qualquer responsável vinculado) é a **entrega** (trouxe o aluno), comparada com o horário de **entrada**.
- **Todo registro depois** é **retirada**, comparada com o horário de **saída**.
- Leitura repetida do mesmo responsável com o card ainda na fila (até 30 min) não cria outro card.
- Se a ordem não valer (ex.: o aluno chegou sozinho e o responsável só veio buscar), use **Trocar para retirada/entrega** no card.

Exemplo: entrada 07:30 e saída 12:00. A 1ª passagem do dia, às 07:19, é entrega **adiantada**; a seguinte, às 12:25, é retirada **atrasada** (com 10 min de tolerância). Com vários alunos, vale o de maior diferença; aluno que **já foi retirado** no dia não conta (ex.: o pai levou a irmã e o tio chega depois para o irmão: o atraso é calculado só pelo irmão). No relatório de atrasos **por aluno**, cada aluno aparece só quando ele próprio estava atrasado.

**Contraturno (opcional):** para o aluno que, em alguns dias da semana, fica também em outra turma (ex.: integral com oficinas à tarde). No cadastro do aluno, no quadro **Contraturno**, escolha a **turma do contraturno** e marque os **dias da semana**; informe também o **horário de saída** desses dias (obrigatório quando há contraturno); a entrada é opcional (em branco = a entrada normal do aluno). Nos dias marcados:

- a entrega/retirada e o atraso usam os horários do contraturno (ex.: saída 17:30 em vez de 12:00);
- o painel mostra a turma do contraturno quando o responsável chega fora do horário normal (ex.: depois das 12:00 aparece "Oficina B · contraturno"); antes disso, a turma principal;
- nos outros dias, vale o horário normal.

A lista de alunos mostra o contraturno abaixo da turma, o filtro por turma (lista de alunos e histórico) inclui os alunos do contraturno, e a lista de turmas mostra quantos alunos estão no contraturno. Excluir a turma do contraturno remove o contraturno dos alunos.

**Campos obrigatórios:** em todos os formulários, os campos obrigatórios têm um asterisco vermelho (**\***); os demais são opcionais.

### 4.3 Responsáveis

**Responsáveis → Novo responsável:**

- **Nome**, **parentesco**, **CPF** e **telefone** (obrigatórios). O CPF é conferido pelos dígitos verificadores e não pode se repetir entre responsáveis.
- **Foto do rosto** (opcional): é ela que vai para o leitor facial; sem foto a pessoa não é enviada ao leitor até a foto ser cadastrada — veja a seção [4.5](#45-fotos-como-tirar-uma-boa-foto).
- **Alunos que pode retirar.**
- **Leitores:** todos ou só os selecionados (útil quando há mais de uma entrada).
- **Termo de consentimento** (seção [4.7](#47-termo-de-consentimento-lgpd)).

Depois de salvar, o cadastro é **enviado automaticamente** ao leitor. A coluna **Leitor** mostra a situação: *No leitor*, *Pendente* ou *Erro* (passe o mouse para ver o motivo).

**Testar:** o botão de teste coloca o responsável na fila sem passar pelo leitor — útil para conferir o painel.

### 4.4 Funcionários

- **Tipo:** **Interno** (da escola) ou **Prestador de serviço** (terceirizado). Obrigatório; os funcionários já cadastrados ficaram como internos.
- **Cargo / função:** campo de texto livre (digite o cargo).
- Na lista, a coluna **Tipo** e o filtro **Todos os tipos / Interno / Prestador de serviço**. No **Histórico funcionários**, os filtros **Tipo** e **Cargo** valem para a frequência, as passagens e as exportações (Excel/PDF).

Pessoas que usam o leitor facial (para registrar acesso) mas **não entram na fila de retirada**: professores, equipe, prestadores. Cadastro igual ao do responsável, sem alunos. Obrigatórios: **nome**, **cargo**, **documento** (RG ou CPF), **telefone**, **horário de entrada** e **horário de saída** (jornada). A jornada é usada no **Histórico de funcionários** (seção [6.4](#64-histórico-de-funcionários-frequência)) para apontar atrasos e saídas antecipadas.

### 4.5 Fotos: como tirar uma boa foto

> A foto **não é obrigatória** no cadastro: se não tiver a foto na hora, salve sem ela e cadastre depois em **Editar**. Enquanto isso, a pessoa aparece com o selo **"Sem foto"**, a coluna Leitor mostra **"Aguardando foto"** e ela **não é enviada ao leitor** (não passa pela catraca). Ao cadastrar a foto, o envio é feito sozinho.

A qualidade da foto define se o leitor vai reconhecer a pessoa.

- Rosto **de frente**, olhando para a câmera, **fundo neutro** e bem iluminado.
- **Sem** óculos escuros, boné, máscara ou cabelo cobrindo o rosto.
- **Apenas uma pessoa** na foto; rosto ocupando boa parte da imagem (padrão 3x4).
- Pode **enviar um arquivo** ou usar **Usar câmera → Capturar** (webcam).

O sistema reduz a foto automaticamente (limite de 100 KB). Se o leitor recusar a foto, o motivo aparece na coluna **Leitor** (ex.: "nenhum rosto detectado", "rosto muito perto/longe", "foto escura demais", "rosto já cadastrado para outra pessoa"): tire outra foto seguindo as dicas.

### 4.6 Inativar, reativar e excluir

- **Inativar:** a pessoa continua cadastrada, mas o leitor **nega o acesso** e ela não entra mais na fila. Use quando um responsável deixa de ser autorizado.
- **Reativar:** volta a valer normalmente.
- **Excluir:** remove o cadastro, os vínculos e a pessoa do leitor; documento, telefone e foto são apagados. O histórico já registrado é mantido, com o nome da pessoa (o registro sai de vez quando a retenção apaga esse histórico).

### 4.7 Termo de consentimento (LGPD)

Fotos de rosto são dados pessoais sensíveis. Ao receber o termo assinado, marque **Termo de consentimento assinado** no cadastro (a data fica registrada). Cadastros sem termo mostram o selo **"Sem termo"**.

### 4.8 Recados da secretaria

Aba **Recados** (permissão *Recados*; o perfil Secretaria já tem):
- **Novo recado:** escolha um ou mais alunos (pesquise por nome ou turma), o tipo (**Aviso** ou **Item para devolver**, com categoria), o texto e, para avisos, se exige **Conferir na saída**. Exemplo: "Entregar bilhete da reunião de pais". Aparece no cartão de qualquer responsável que vier buscar o aluno.
- **Em aberto agora:** tudo que ainda vai aparecer na saída, com **Dar baixa** (ex.: o item já foi devolvido de outra forma), **Editar** e **Excluir** (só para recado registrado por engano; o que teve baixa fica no histórico).
- **Itens de dias anteriores:** itens que ficaram na escola e ainda não voltaram; confira com a família.
- **Histórico:** filtros por período, situação (conferido, devolvido, não devolvido, exibido na saída, expirou sem saída, não conferido), tipo, categoria e busca; exportação para **Excel** e **PDF**.
- Na lista de **Alunos**, o selo **"1 item a devolver"** mostra quem tem item em aberto.

---

## 5. Leitores faciais (Dispositivos)

> Permissão necessária: **dispositivos** (cadastrar) e **leitor** (operar). Perfil Administrador.

### 5.1 Licenças

Cada leitor precisa de **uma licença**, liberada por um **token** fornecido pelo fornecedor do sistema.

1. **Dispositivos → Inserir token.**
2. A janela mostra o **código desta instalação**: copie e envie ao fornecedor ao pedir os tokens.
3. Cole o token recebido e clique em **Inserir**.

Cada token vale para **um leitor** e só pode ser usado uma vez. Quando a licença de um leitor vence, ele deixa de colocar responsáveis na fila: insira o token novo e clique em **Renovar** no dispositivo.

### 5.2 Cadastrar um leitor

1. **Dispositivos → Novo dispositivo.**
2. Informe **nome** (ex.: "Portão principal"), **modelo**, **endereço IP**, **usuário** e **senha** do leitor, e o local.
3. Clique em **Testar conexão**. Se der certo, **Salvar**.

Em alguns minutos, todos os cadastros são enviados ao leitor.

### 5.3 Situação do leitor

| Situação | Significado |
|---|---|
| **Conectado** | Funcionando normalmente |
| **Desconectado** | O sistema não está falando com o leitor (rede, energia ou IP) |
| **Pausado** | Desativado por um administrador |
| **Licença inativa** | Licença vencida, revogada ou emitida para outra máquina/leitor |
| **Reiniciando… / Reset de fábrica…** | Ação em andamento; volta sozinho |

A barra no topo mostra quantos leitores estão conectados.

### 5.4 Ações do leitor

No botão **Ações** de cada leitor:

| Ação | Para quê |
|---|---|
| **Saúde do leitor** | Diagnóstico: relógio, pessoas e faces no aparelho × no sistema, envios com erro, alertas e recomendações |
| **Câmera ao vivo** | Ver a imagem da câmera do leitor (atualiza a cada 2 s; nada é gravado) |
| **Atualizar hora** | Acertar o relógio do leitor com o do sistema |
| **Buscar acessos** | Trazer reconhecimentos que ficaram só no leitor (ex.: após falta de rede) |
| **Reenviar todos os cadastros** | Enviar de novo todas as pessoas ao leitor (ex.: quando a Saúde aponta faces faltando) |
| **Reiniciar dispositivo** | Reiniciar o aparelho; fica fora por cerca de 1 a 2 minutos |
| **Reset de fábrica** | Restrito ao fornecedor. Volta o leitor às configurações de fábrica |

**Editar** altera os dados do leitor; **Pausar** suspende o uso sem excluir.

### 5.5 Envio dos cadastros ao leitor

O envio é **automático**: ao criar, alterar, inativar ou excluir uma pessoa. Se o leitor estiver fora do ar, o envio fica **pendente** e é feito quando ele voltar (o sistema tenta a cada minuto). Reconhecimentos feitos com o sistema desligado também são recuperados quando ele volta.

---

## 6. Histórico e relatórios

> Permissão necessária: **historico** (perfis Secretaria e Administrador).

O histórico fica em duas abas: **Histórico alunos** (retiradas e passagens dos responsáveis) e **Histórico funcionários** (frequência da equipe).

### 6.1 Histórico de alunos: retiradas e acessos

**Histórico alunos** mostra:

- **Retiradas:** quem chegou, quando, quais alunos, se foi entregue, por quem, tempo de espera, **horário** (entrega ou retirada, previsto e situação: adiantado, no horário ou atrasado) e observações.
- **Acessos:** os reconhecimentos dos leitores de **responsáveis** e de pessoas **não identificadas**, inclusive acessos negados (os funcionários ficam na outra aba).
- **Resumo:** retiradas do período, entregues, aguardando, espera média, **atrasados** e **adiantados**.

### 6.2 Busca e filtros

- **Período** (datas e horários), **turma**, **situação**, **leitor**, **tipo de pessoa** (responsáveis ou não identificados), **quem entregou**, tempo de espera e **Movimento** (só entregas ou só retiradas), em **Mais filtros**.
- **Pontualidade**, ao lado do Leitor: fora do horário (qualquer), **entrega atrasada**, **entrega adiantada**, **retirada adiantada** (saída antecipada), **retirada atrasada** ou no horário. A coluna **Pontualidade** da tabela mostra o selo **Atrasado N min** ou **Adiantado N min**, se foi entrega ou retirada e o horário previsto; os cartões **Entregas atrasadas**, **Entregas adiantadas**, **Retiradas adiantadas** e **Retiradas atrasadas** do resumo filtram a tabela com um clique (outro clique mostra todos). Vale para a tela, o Excel e o PDF.
- A **busca** aceita várias palavras, ignora acentos e maiúsculas e procura em responsável, aluno, turma, documento, observação, leitor e quem entregou. Use **aspas** para buscar uma frase exata.

### 6.3 Pontualidade e atrasos dos responsáveis

Use o filtro **Pontualidade** para ver só quem chegou atrasado (ou adiantado). A seção **Atrasos** (só retiradas) mostra quantas retiradas foram com atraso, a média, e listas **por responsável** (quantas vezes, maior atraso, último) e **por aluno**. O atraso é calculado na chegada, comparando com o horário de saída do cadastro do aluno, com a tolerância do aluno (seções [4.1](#41-turmas-e-tolerâncias-de-horário) e [4.2](#42-alunos)).

### 6.4 Histórico de funcionários: frequência

**Histórico funcionários** mostra, por dia e por funcionário:

- **Entrada, saída e intervalo:** o meio da jornada separa as batidas do dia. A 1ª batida **antes do meio** é a entrada; a última **depois do meio** é a saída; as do meio (ex.: almoço) aparecem como **intervalo**. Ex.: jornada 08:00–17:00 (meio 12:30) e uma batida só às 17:05 → é a **saída**, e o dia fica "Sem registro de entrada".
- Filtro **Pontualidade**: com ocorrência (entrada atrasada, saída adiantada ou sem registro), fora do horário (qualquer), entrada atrasada, entrada adiantada, saída adiantada, saída atrasada ou no horário — vale para a tela, o Excel e o PDF. Os cartões **Entradas atrasadas**, **Entradas adiantadas**, **Saídas adiantadas** e **Saídas atrasadas** do resumo também filtram com um clique.
- **Entrada e saída** ganham o selo **Adiantado** ou **Atrasado** quando passam da **tolerância do funcionário** (no topo da tela Funcionários), que vale igual na entrada e na saída.
- **Situação** do dia:
  - **No horário**;
  - **Entrada atrasada N min** / **Entrada adiantada N min**;
  - **Saída adiantada N min** (saiu antes) / **Saída atrasada N min** (saiu depois);
  - **Sem registro de entrada** (só batidas depois do meio da jornada);
  - **Sem registro de saída** (só batidas antes do meio da jornada);
  - **Em expediente** (hoje, ainda antes do horário de saída);
  - **Sem horário cadastrado** (funcionário sem jornada no cadastro).
- **Resumo:** funcionários, dias registrados, dias sem entrada e sem saída; na linha de baixo, entradas atrasadas e adiantadas e saídas adiantadas e atrasadas.
- **Passagens no leitor:** a lista de todas as passagens dos funcionários, inclusive as negadas.

> A frequência é calculada com o horário atual do cadastro: se a jornada mudar, os dias anteriores passam a ser comparados com o horário novo. Dias sem nenhuma passagem (faltas) não aparecem.

### 6.5 Exportar para Excel e PDF

Os botões **Excel** e **PDF** exportam exatamente o que está filtrado na tela (retiradas, acessos, atrasos, frequência ou passagens de funcionários). O PDF abre a janela de impressão: escolha **Salvar como PDF** ou imprima.

---

## 7. Administração

### 7.1 Usuários e perfis

> Permissão necessária: **usuarios**.

- **Novo usuário:** nome, login, e-mail (opcional, usado no "Esqueceu a senha?"), perfil e senha inicial — a pessoa troca no primeiro acesso.
- **Desativar** um usuário encerra na hora as sessões abertas dele.
- **Perfis:** crie perfis com as permissões desejadas. O sistema impede remover o último administrador.

**Permissões disponíveis:** ver a fila; confirmar entregas; cadastros; histórico; operar leitores; cadastrar dispositivos e licenças; backup; diagnóstico; identidade visual; usuários.

### 7.2 Identidade visual

> Permissão necessária: **identidade**.

- **Nome da escola**, **logo** (PNG/SVG com fundo transparente, horizontal, até 100 KB) e **cores** (o contraste do texto é ajustado automaticamente).
- **Menu da administração:** cor da fonte das abas e cor ao **passar o mouse** (também usada na aba aberta), uma para o **modo claro** e outra para o **modo escuro**. Campo em branco = cor padrão.
- **Cores por item do menu:** cada aba (Responsáveis, Alunos, Turmas, Histórico…) pode ter **fonte** e **fundo** próprios, e outra fonte e outro fundo **ao passar o mouse** (também usados na aba aberta). Escolha **Modo claro** ou **Modo escuro** no topo da tabela: cada modo tem as suas cores; **Copiar do modo claro/escuro** repete as do outro modo. Clique no quadrado para escolher a cor; **×** volta ao padrão e **Limpar** tira todas as cores do item naquele modo. Sem cor de mouse, o item mantém a sua cor normal; sem cor nenhuma, usa a cor geral do menu.
- **Exportar / Importar cores (JSON):** leva as cores do menu da administração (gerais e de cada item, no modo claro e no escuro) para outra instalação. **Exportar** baixa um arquivo `cores-menu-AAAA-MM-DD.json` com o que está na tela; na outra instalação, **Importar** carrega as cores no formulário (confira a prévia) e elas só valem depois de **Salvar**. Itens do arquivo que não existem no menu daquela instalação são ignorados e avisados. Logos, textos e as demais cores não vão no arquivo.
- A prévia mostra o menu completo nos dois modos (passe o mouse nos itens) e avisa quais itens ficaram difíceis de ler. **Restaurar cores padrão** volta todas as cores ao original.
- **Tela de entrada:** logo própria, título, mensagem, cor e imagem de fundo.

As mudanças aparecem na hora em todos os painéis abertos.

### 7.3 Backup

> Permissão necessária: **backup**.

- Ative o **backup automático** (diário, semanal ou a cada X horas), escolha a **pasta** e quantas cópias manter.
- **Executar agora** faz uma cópia na hora. **Baixar** salva uma cópia no seu computador.
- O arquivo contém banco, fotos e configurações, **criptografado**: só abre com a **senha de backup** definida na instalação.
- Guarde cópias **fora do computador da escola** (pendrive, HD externo) com regularidade.

> A restauração de um backup é feita pelo fornecedor/suporte.

### 7.4 Retenção de dados

Em **Backup → Retenção**: por quanto tempo o histórico e as fotos de eventos são guardados. Dados mais antigos são eliminados automaticamente (exigência de privacidade). Os recados seguem o prazo do histórico, exceto itens para devolver ainda em aberto, que só são eliminados depois da baixa. A política aparece nos relatórios.

### 7.5 Diagnóstico

> Permissão necessária: **diagnostico**.

- **Verificar sistema:** confere banco de dados, leitores, licenças, backup, senhas, LGPD e o serviço, sem alterar nada. Itens em **Atenção** ou **Problema** trazem a orientação.
- **Executar testes:** roda os testes automáticos num ambiente separado, sem mexer nos dados reais.
- **Mapa de funcionalidades:** tudo o que o sistema faz e onde fica.
- **Modo demonstração (showroom):** liga o botão **Limpar demonstração** no painel (seção [3.7](#37-modo-demonstração-showroom)). Na escola, mantenha desligado.

### 7.6 Atualização do sistema

Quando o fornecedor enviar um **pacote de atualização**, em instalações que oferecem essa opção:

1. Faça um backup (**Executar agora**).
2. **Diagnóstico → Versão e atualização → Atualizar sistema** → escolha o arquivo recebido.
3. Aguarde cerca de 1 minuto (o painel volta sozinho) até aparecer **Aplicada**. Painéis e telas da administração abertos em outros computadores recarregam sozinhos com a versão nova.

No **Windows** o pacote não é aplicado por esta tela: a atualização é feita rodando o **instalador (.exe) mais recente** na mesma pasta da instalação, que também mantém todos os dados.

O sistema só aceita pacotes autênticos do fornecedor, mantém todos os dados e, se a versão nova não iniciar, **volta sozinho** à anterior (aparece **Revertida**). Prefira atualizar fora do horário de saída.

---

## 8. Boas práticas de segurança e privacidade

- **Um usuário por pessoa**, com o perfil mínimo necessário. Nunca compartilhe senhas.
- **Desative** o usuário de quem saiu da equipe no mesmo dia.
- **Inative** responsáveis que perderam a autorização — o leitor passa a negar o acesso.
- Mantenha o **termo de consentimento** de todos os cadastros com foto.
- Confira o **backup** semanalmente e guarde cópias fora da escola.
- Não deixe a administração aberta em computadores de uso geral; use **Sair**.
- O computador do sistema deve ficar ligado durante o horário escolar e na **rede cabeada**.

---

## 9. Problemas comuns

| Sintoma | O que verificar |
|---|---|
| Responsável passou no leitor e **não apareceu na fila** | Leitor **Conectado**? Cadastro **No leitor** (não *Pendente*/*Erro*)? Responsável **ativo** e com **alunos vinculados**? Licença do leitor válida? |
| Leitor **Desconectado** | Energia e cabo de rede do leitor; IP correto em **Editar**; use **Testar conexão** |
| Cadastro com **Erro** na coluna Leitor | Passe o mouse para ver o motivo; normalmente é a foto — tire outra (seção [4.5](#45-fotos-como-tirar-uma-boa-foto)) |
| Leitor reconhece mal | Foto de baixa qualidade; iluminação forte atrás da pessoa; use **Saúde do leitor** e **Câmera ao vivo** |
| Horário errado nos registros | **Ações → Atualizar hora** no leitor; confira o relógio do computador |
| Painel **sem som** | Clique em **Ativar som**; confira o volume e a saída de áudio (TV/HDMI) |
| Painel pede login toda hora | Use um usuário de perfil Portaria no painel e não limpe os dados do navegador |
| "Nenhuma licença disponível" | Insira um token novo em **Dispositivos → Inserir token** |
| Leitor com **Licença inativa** | Licença vencida ou de outro leitor/máquina: peça um token novo ao fornecedor e clique em **Renovar** |
| Esqueci a senha do administrador | Outro administrador pode definir uma nova; sem nenhum, contate o suporte |

Se o problema continuar, rode **Diagnóstico → Verificar sistema** e envie ao suporte uma foto da tela.

---

## 10. Glossário

| Termo | Significado |
|---|---|
| **Fila de retirada** | Lista de responsáveis reconhecidos aguardando a entrega dos alunos |
| **Painel** | Tela da fila, geralmente numa TV na portaria |
| **Leitor / dispositivo** | Aparelho de reconhecimento facial instalado na entrada |
| **Responsável** | Pessoa autorizada a retirar um ou mais alunos |
| **Funcionário** | Pessoa com acesso pelo leitor que não entra na fila |
| **Token** | Código de licença que libera um leitor |
| **Código da instalação** | Identificação do computador da escola, usada pelo fornecedor para emitir tokens |
| **Sincronização** | Envio automático dos cadastros e fotos aos leitores |
| **Tolerância** | Minutos antes e depois do horário previsto que ainda contam como "no horário". Há uma para o aluno (entrega e retirada) e outra para o funcionário (entrada e saída) |
| **Pontualidade** | Situação de uma passagem em relação ao horário previsto: adiantado, no horário ou atrasado |
| **Jornada** | Horário de entrada e de saída do funcionário, usado no Histórico de funcionários |
| **Retenção** | Prazo de guarda do histórico e das fotos de eventos |
| **Backup** | Cópia de segurança criptografada de todos os dados |
