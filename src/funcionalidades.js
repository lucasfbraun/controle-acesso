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
  { id: 'F14', modulo: 'Leitores', nome: 'Licenças (tokens)', onde: 'Admin → Dispositivos', permissao: 'dispositivos', descricao: 'Token assinado, uso único, 1 licença = 1 dispositivo, com vencimento.' },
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
  { id: 'F22', modulo: 'Relatórios', nome: 'Exportação Excel e PDF', onde: 'Admin → Histórico', permissao: 'historico', descricao: 'Planilha .xlsx nativa e relatório PDF, respeitando os filtros.' },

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
];
