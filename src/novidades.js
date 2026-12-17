// Novidades de cada versão do SIPRE, da mais nova para a mais antiga. Mostradas em Admin → Diagnóstico → Versão e atualização.
// A cada entrega: subir "version" no package.json (correção: 1.1.0 → 1.1.1; novidade: 1.1.x → 1.2.0) e registrar aqui.
// Os geradores de pacote (.sipre, Linux e Windows) recusam gerar se a versão do package.json não estiver nesta lista.
export const NOVIDADES = [
  {
    versao: '1.2.0', data: '2026-12-17',
    itens: [
      'Painel: acesso NEGADO no leitor aparece em vermelho acima da fila com "Comparecer à secretaria" (foto do leitor, nome, horário, motivo) até a portaria clicar em Ciente.',
      'Painel: o 1º registro do aluno no dia é sempre a ENTREGA; tudo o que vier depois é RETIRADA (leitura repetida com o card na fila não duplica).',
      'Cadastro do aluno: CPF deixa de ser obrigatório (se informado, continua validado e único).',
    ],
  },
  {
    versao: '1.1.0', data: '2026-12-13',
    itens: [
      'Painel: card de aluno atrasado ou adiantado com borda e faixa vermelhas, chacoalhada e pulso (entrada e saída).',
      'Painel: etiqueta Entrega/Retirada em todo card e botão "Trocar para…" quando a classificação estiver errada.',
      'Recados e itens para devolver (remédio, objeto, documento), com data, agendamento e conferência obrigatória na saída.',
      'Históricos de alunos e funcionários com filtro e cartões de pontualidade: entrega/entrada e retirada/saída, atrasadas ou adiantadas.',
      'Histórico de alunos com a coluna Recados/itens (tela, Excel e PDF).',
      'Horários de entrada e saída no cadastro do aluno e do funcionário; tolerância do aluno (Turmas) e do funcionário (Funcionários).',
      'Contraturno opcional do aluno; funcionário com tipo (interno ou prestador de serviço).',
      'Cadastros de aluno, funcionário e responsável em duas colunas, com o Salvar sempre visível; foto do rosto opcional.',
      'Identidade visual: cores do menu da administração (geral e por item, modo claro e escuro), com exportação e importação em JSON.',
      'Modo demonstração (showroom) para limpar as passagens de teste.',
      'Administração instalável como aplicativo; painel de retirada dentro do admin.',
      'Atualização mais segura no Windows e no Linux; desinstaladores completos.',
      'Correções dos testes gerais.',
    ],
  },
  { versao: '1.0.0', data: '2026-12-05', itens: ['Primeira versão instalada na escola.'] },
];

/** Compara versões "a.b.c": negativo se a < b. */
export function compararVersoes(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
