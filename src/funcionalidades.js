// Mapa de funcionalidades da aplicação.
// Cada item indica onde fica, qual permissão exige e qual teste automatizado o cobre:
// os testes em test/*.test.js trazem o código da funcionalidade no título, ex.: "[F05] ...".
// A aba Diagnóstico usa este mapa para mostrar a cobertura e o resultado da última execução.
export const FUNCIONALIDADES = [
  // Acesso e segurança
  { id: 'F01', modulo: 'Acesso', nome: 'Login e logout', onde: 'Admin, Painel, Licenciador', permissao: '—', descricao: 'Entrada por usuário e senha com sessão por cookie seguro; logout encerra a sessão.' },
  { id: 'F02', modulo: 'Acesso', nome: 'Troca obrigatória de senha', onde: 'Primeiro login', permissao: '—', descricao: 'Senha inicial ou definida por outra pessoa precisa ser trocada; a API bloqueia o restante até a troca.' },
  { id: 'F03', modulo: 'Acesso', nome: 'Minha conta', onde: 'Admin → Minha conta', permissao: '—', descricao: 'Troca da própria senha com conferência da senha atual.' },
  { id: 'F04', modulo: 'Acesso', nome: 'Usuários', onde: 'Admin → Usuários', permissao: 'usuarios', descricao: 'Cadastro, edição, desativação e exclusão de usuários; desativar derruba as sessões.' },
  { id: 'F05', modulo: 'Acesso', nome: 'Perfis e permissões', onde: 'Admin → Usuários', permissao: 'usuarios', descricao: 'Perfis com permissões; proteção contra remover o último administrador; API bloqueia o que o perfil não pode.' },
  { id: 'F06', modulo: 'Acesso', nome: 'Licenciador com acesso total', onde: '/licenciador e Admin', permissao: 'todas', descricao: 'Usuário oculto do fornecedor com todas as permissões da aplicação, inclusive rotas futuras.' },

  // Cadastros
  { id: 'F07', modulo: 'Cadastros', nome: 'Turmas', onde: 'Admin → Turmas', permissao: 'cadastros', descricao: 'Turmas/salas com período.' },
  { id: 'F08', modulo: 'Cadastros', nome: 'Alunos', onde: 'Admin → Alunos', permissao: 'cadastros', descricao: 'Alunos com turma e foto (até 100 KB).' },
  { id: 'F09', modulo: 'Cadastros', nome: 'Responsáveis', onde: 'Admin → Responsáveis', permissao: 'cadastros', descricao: 'Responsáveis com foto do rosto, parentesco, vínculo com alunos e envio aos leitores.' },
  { id: 'F10', modulo: 'Cadastros', nome: 'Funcionários', onde: 'Admin → Funcionários', permissao: 'cadastros', descricao: 'Pessoas com facial nos leitores que não entram na fila de retirada.' },
  { id: 'F11', modulo: 'Cadastros', nome: 'Inativar e reativar pessoas', onde: 'Responsáveis / Funcionários', permissao: 'cadastros', descricao: 'Inativo continua no leitor com validade vencida (acesso negado).' },
  { id: 'F12', modulo: 'Cadastros', nome: 'Acesso por dispositivo', onde: 'Cadastro da pessoa', permissao: 'cadastros', descricao: 'Pessoa com acesso a todos os leitores ou só aos selecionados.' },
  { id: 'F13', modulo: 'Cadastros', nome: 'Limite de 100 KB por imagem', onde: 'Fotos, logos, fundo', permissao: 'cadastros / identidade', descricao: 'O servidor recusa imagens acima de 100 KB; o admin comprime antes de enviar.' },

  // Leitores
  { id: 'F14', modulo: 'Leitores', nome: 'Licenças (tokens)', onde: 'Admin → Dispositivos', permissao: 'dispositivos', descricao: 'Token assinado, uso único, 1 licença = 1 dispositivo, com vencimento. O admin mostra só ativa/inativa (sem vencimentos nem datas, nem para o licenciador); vencimentos e datas ficam em /licenciador.' },
  { id: 'F15', modulo: 'Leitores', nome: 'Cadastro de dispositivos', onde: 'Admin → Dispositivos', permissao: 'dispositivos', descricao: 'Somente modelos homologados; excluir devolve a licença; senha do leitor cifrada no banco.' },
  { id: 'F16', modulo: 'Leitores', nome: 'Sincronização de pessoas', onde: 'Automática', permissao: '—', descricao: 'Envio, atualização, inativação e remoção nos leitores, com fila quando o leitor está fora do ar.' },
  { id: 'F17', modulo: 'Leitores', nome: 'Leitura de reconhecimentos', onde: 'Automática', permissao: '—', descricao: 'Consulta dos registros do leitor a cada 1,5 s e receptor push (/notification).' },

  // Painel
  { id: 'F18', modulo: 'Painel', nome: 'Fila de retirada', onde: 'Painel da TV', permissao: 'painel.ver', descricao: 'Responsável reconhecido entra uma vez na fila, em ordem de chegada, com alunos e turmas.' },
  { id: 'F19', modulo: 'Painel', nome: 'Confirmar entrega', onde: 'Painel da TV', permissao: 'painel.entregar', descricao: 'Entregue, observação e desfazer, registrando quem confirmou.' },
  { id: 'F20', modulo: 'Painel', nome: 'Atualização em tempo real', onde: 'Painel da TV', permissao: 'painel.ver', descricao: 'Fila e status dos leitores enviados por SSE com reconexão automática.' },

  // Histórico e relatórios
  { id: 'F21', modulo: 'Relatórios', nome: 'Histórico de retiradas e acessos', onde: 'Admin → Histórico', permissao: 'historico', descricao: 'Filtros por período, busca, situação, resultado, leitor e tipo de pessoa.' },
  { id: 'F32', modulo: 'Relatórios', nome: 'Busca avançada no histórico', onde: 'Admin → Histórico', permissao: 'historico', descricao: 'Sem acentos/maiúsculas, várias palavras, frase entre aspas; por responsável, aluno, turma, documento, observação, leitor e quem entregou; filtros de turma, entregue por, horário e espera.' },
  { id: 'F22', modulo: 'Relatórios', nome: 'Exportação Excel e PDF', onde: 'Admin → Histórico', permissao: 'historico', descricao: 'Planilha .xlsx nativa (testada) e relatório PDF gerado no navegador (validação manual), respeitando os filtros.' },

  // Identidade visual
  { id: 'F23', modulo: 'Identidade', nome: 'Identidade visual', onde: 'Admin → Identidade visual', permissao: 'identidade', descricao: 'Nome da escola, logo e cores com contraste automático.' },
  { id: 'F24', modulo: 'Identidade', nome: 'Tela de login personalizada', onde: 'Admin → Identidade visual', permissao: 'identidade', descricao: 'Logo, título, mensagem, cor e imagem de fundo do login.' },

  // Backup e LGPD
  { id: 'F25', modulo: 'Backup', nome: 'Backup criptografado', onde: 'Admin → Backup', permissao: 'backup', descricao: 'Agendado ou "Executar agora"; arquivo cifrado; retenção de cópias.' },
  { id: 'F26', modulo: 'Backup', nome: 'Importação de banco', onde: '/licenciador', permissao: 'licenciador', descricao: 'Só com a senha de descriptografia; backup de segurança antes de importar.' },
  { id: 'F27', modulo: 'LGPD', nome: 'Retenção de dados', onde: 'Admin → Backup', permissao: 'backup', descricao: 'Eliminação automática do histórico antigo; política exibida nos relatórios.' },
  { id: 'F28', modulo: 'LGPD', nome: 'Termo de consentimento', onde: 'Cadastro da pessoa', permissao: 'cadastros', descricao: 'Registro da data do termo; selo "Sem termo" nos cadastros sem consentimento.' },
  { id: 'F29', modulo: 'LGPD', nome: 'Fotos protegidas', onde: 'Todas as telas', permissao: '—', descricao: 'Fotos de pessoas só são servidas a usuários logados.' },

  // Sistema
  { id: 'F30', modulo: 'Sistema', nome: 'Diagnóstico e testes', onde: 'Admin → Diagnóstico', permissao: 'diagnostico', descricao: 'Verificação do ambiente e execução dos testes automatizados pela interface.' },
  { id: 'F31', modulo: 'Sistema', nome: 'Licenciador: geração de tokens', onde: '/licenciador', permissao: 'licenciador', descricao: 'Tokens com quantidade, vencimento e cliente; histórico dos gerados.' },

  // Operação e infraestrutura
  { id: 'F33', modulo: 'Leitores', nome: 'Operação dos leitores', onde: 'Admin → Dispositivos', permissao: 'dispositivos / leitor', descricao: 'Testar conexão, editar e pausar dispositivo, renovar licença vencida, acertar relógio, buscar eventos no leitor; comunicação HTTP Digest.' },
  { id: 'F34', modulo: 'Cadastros', nome: 'Simular reconhecimento', onde: 'Responsáveis → Testar; npm run simular', permissao: 'cadastros', descricao: 'Coloca um responsável na fila sem passar pelo leitor, para testar o painel.' },
  { id: 'F35', modulo: 'Sistema', nome: 'Barra de status', onde: 'Topo do admin e do painel', permissao: '—', descricao: 'Leitores conectados, painéis abertos e pessoas pendentes de sincronização.' },
  { id: 'F36', modulo: 'Backup', nome: 'Download, pastas e importação pela pasta', onde: 'Admin → Backup; /licenciador', permissao: 'backup / licenciador', descricao: 'Baixar backup, navegar e verificar pastas do servidor, retenção de cópias e importação de um backup da pasta configurada.' },
  { id: 'F37', modulo: 'LGPD', nome: 'Fotos de eventos', onde: 'Automática', permissao: '—', descricao: 'Fotos registradas pelos leitores: acesso só com login e eliminação após o prazo de retenção.' },
  { id: 'F38', modulo: 'Painel', nome: 'Som, relógio e tempo de espera', onde: 'Painel da TV', permissao: 'painel.ver', descricao: 'Aviso sonoro a cada chegada, relógio e contador de espera com cores.', validacaoManual: 'Abrir o painel, ativar o som e simular um reconhecimento.' },
  { id: 'F39', modulo: 'Sistema', nome: 'Início automático e supervisor', onde: 'iniciar-servidor.bat, atalhos, serviço do Windows', permissao: '—', descricao: 'Supervisor reinicia o servidor se cair e impede duas cópias; atalhos de inicialização e serviço do Windows.' },
  { id: 'F41', modulo: 'Leitores', nome: 'Revogação de licenças', onde: '/licenciador → Revogar licenças', permissao: 'licencas.gerar', descricao: 'O licenciador revoga um token (completo ou id): o dispositivo para na hora, o token não pode ser reinserido e a revogação sobrevive à importação de backups; pode ser desfeita.' },
  { id: 'F42', modulo: 'Acesso', nome: 'Esqueceu a senha?', onde: 'Telas de login (admin e painel) → /redefinir-senha', permissao: '—', descricao: 'Link de uso único por e-mail, válido por 30 min; resposta igual para quem não existe; limite por IP; e-mail opcional no cadastro de usuário.' },
  { id: 'F43', modulo: 'Sistema', nome: 'E-mail (SMTP / Brevo)', onde: '/licenciador → E-mail (SMTP)', permissao: 'licencas.gerar', descricao: 'Configuração SMTP com padrões do Brevo (smtp-relay.brevo.com, 587 STARTTLS / 465 SSL), chave cifrada e envio de teste.', validacaoManual: 'Configurar com a conta Brevo real e usar Enviar teste.' },
  { id: 'F44', modulo: 'Identidade', nome: 'Modo escuro', onde: 'Botão de tema no cabeçalho (painel, admin e licenciador)', permissao: '—', descricao: 'Automático (segue o sistema), claro ou escuro; lembrado por navegador; sem piscar ao abrir; logos ganham placa clara no escuro.', validacaoManual: 'Clicar no botão de tema e conferir as telas.' },
  { id: 'F45', modulo: 'Leitores', nome: 'Geradores de tokens', onde: '/licenciador → Geradores de tokens', permissao: 'licencas.gerar', descricao: 'O licenciador cria acessos que só geram tokens de dispositivo (veem só os próprios tokens); não revogam, não importam, não configuram e-mail e não entram na escola. Ativar, inativar, nova senha e excluir.' },
  { id: 'F46', modulo: 'Cadastros', nome: 'Vínculo aluno × responsável', onde: 'Admin → Responsáveis (alunos que pode retirar) e Alunos (responsáveis que podem retirar)', permissao: 'cadastros', descricao: 'Vínculo pelos dois lados; ao salvar responsável, aluno ou turma, os painéis abertos recebem a fila atualizada na hora.' },
  { id: 'F55', modulo: 'Sistema', nome: 'Instalação no Ubuntu (Linux)', onde: 'npm run instalador:linux → SIPRE-Linux-<versão>.tar.gz → sudo bash instalar.sh', permissao: '—', descricao: 'Pacote offline com Node.js embutido: serviço systemd (sobe ao ligar, reinicia se cair, usuário sem privilégios), atalhos de Administração e Painel na Área de Trabalho, painel em tela cheia ao entrar, login automático opcional, sem suspensão; atualização mantém dados.' },
  { id: 'F54', modulo: 'Leitores', nome: 'Saúde do leitor, câmera ao vivo, reenviar todos e reset de fábrica', onde: 'Admin → Dispositivos → Ações', permissao: 'leitor', descricao: 'Saúde: relógio, firmware e recursos liberados, pessoas/faces no aparelho × sistema e alertas; câmera ao vivo (snapshot.cgi, sem gravar); reenviar todos os cadastros; reset de fábrica mantendo usuários (type=1) ou apagando tudo (type=0), só licenciador, com senha e nome digitado.' },
  { id: 'F53', modulo: 'Relatórios', nome: 'Atraso do responsável em relação ao horário de saída', onde: 'Admin → Turmas (horários) · Painel · Admin → Histórico', permissao: 'cadastros', descricao: 'Horário de saída por período (Manhã/Tarde/Integral) com exceção por turma e tolerância; o atraso é gravado na chegada, aparece como selo no painel, coluna e filtro no histórico (Excel/PDF) e no relatório de atrasos por responsável e por aluno.' },
  { id: 'F52', modulo: 'Leitores', nome: 'Ações do dispositivo: atualizar hora e reiniciar', onde: 'Admin → Dispositivos → Ações', permissao: 'leitor', descricao: 'Menu Ações por leitor conectado: atualizar hora (informa a diferença), buscar acessos e reiniciar (magicBox.cgi?action=reboot, com confirmação e situação "Reiniciando…" até o leitor voltar).' },
  { id: 'F51', modulo: 'Segurança', nome: 'CSP e endurecimento', onde: 'Todas as páginas e a API', permissao: '—', descricao: 'Sem JavaScript inline (CSS/JS em public/css e public/js); CSP script-src self e cabeçalhos de segurança; limite de tentativas de login; push só de leitores cadastrados; teste de leitor não envia senha a outro IP; backup só em disco local, nomes validados e sem acessos de licenciamento; erros internos genéricos.' },
  { id: 'F50', modulo: 'Licenciador', nome: 'Redefinir banco de dados', onde: 'Licenciador → Redefinir banco de dados', permissao: 'licenciador', descricao: 'Apaga usuários da escola, perfis personalizados, turmas, alunos, responsáveis, funcionários, vínculos, fotos e histórico; recria o admin inicial (troca obrigatória). Mantém licenciador, geradores, licenças/tokens, revogações, identidade, e-mail, backup e retenção (dispositivos opcionalmente). Senha do licenciador + frase REDEFINIR, backup de segurança antes, remoção nos leitores conectados.' },
  { id: 'F49', modulo: 'Identidade', nome: 'Paleta e logo SIPRE', onde: 'Painel, admin, licenciador e telas de login', permissao: '—', descricao: 'Verde da logo (#38c808) em todos os botões (texto escuro) e destaques, links em verde mais fechado, neutros esverdeados e preto da logo no escuro; mantém fonte, raios e estilo Apple. Logo SIPRE nos cabeçalhos e logins (versões para claro e escuro); cores azuis padrão antigas migram sozinhas.' },
  { id: 'F48', modulo: 'Licenciador', nome: 'E-mail semanal que mantém a chave SMTP ativa', onde: 'Licenciador → E-mail (SMTP)', permissao: 'licenciador', descricao: 'O Brevo apaga chaves SMTP sem uso por 90 dias: com o SMTP configurado e um destino definido, envia 1 e-mail por semana (nova tentativa em 6 h se falhar); mostra último/próximo envio e erro; botão Enviar agora. Destino padrão em config.json → email.manterAtivaPara, embutido no instalador.' },
  { id: 'F47', modulo: 'Painel', nome: 'Aviso de aluno já retirado hoje', onde: 'Painel de retirada', permissao: 'painel', descricao: 'Aluno pode ter vários responsáveis. Se já foi entregue hoje e outro responsável (ou o mesmo) passa no leitor, o card fica invertido na paleta SIPRE (preto/claro com faixa verde) com "já foi retirado(a) hoje por X às HH:MM"; com vários alunos, só os já retirados ficam marcados. Vale só para o dia; desfazer a entrega remove o aviso.' },
  { id: 'F40', modulo: 'Sistema', nome: 'HTTPS na rede local', onde: 'npm run https:configurar', permissao: '—', descricao: 'Certificado para a rede local (webcam em outros computadores); a verificação do sistema confirma se está ativo.', validacaoManual: 'Executar npm run https:configurar e abrir https://<ip>:3443/admin.' },
];
