import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DIR_DADOS, DIR_FOTOS, DIR_EVENTOS } from './config.js';

for (const d of [DIR_DADOS, DIR_FOTOS, DIR_EVENTOS]) mkdirSync(d, { recursive: true });

export const db = new DatabaseSync(join(DIR_DADOS, 'escola.db'));

/** Normaliza texto para busca: sem acentos e em minúsculas ("João" → "joao"). */
export const normalizar = (s) => (s == null ? '' : String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ª/g, 'a').replace(/º|°/g, 'o').replace(/ß/g, 'ss').toLowerCase());
db.function('sem_acento', { deterministic: true }, (s) => (s == null ? null : normalizar(s)));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS turmas (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    nome    TEXT NOT NULL,
    periodo TEXT
  );

  CREATE TABLE IF NOT EXISTS alunos (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    nome     TEXT NOT NULL,
    turma_id INTEGER REFERENCES turmas(id) ON DELETE SET NULL,
    foto     TEXT,
    ativo    INTEGER NOT NULL DEFAULT 1
  );

  -- O id do responsável é usado como UserID no leitor facial.
  CREATE TABLE IF NOT EXISTS responsaveis (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    documento   TEXT,
    telefone    TEXT,
    parentesco  TEXT,
    foto        TEXT,
    ativo       INTEGER NOT NULL DEFAULT 1,
    sync_status TEXT NOT NULL DEFAULT 'pendente', -- pendente | ok | erro | remover | sem_foto (não vai ao leitor)
    sync_erro   TEXT,
    sync_em     TEXT
  );

  CREATE TABLE IF NOT EXISTS responsavel_aluno (
    responsavel_id INTEGER NOT NULL REFERENCES responsaveis(id) ON DELETE CASCADE,
    aluno_id       INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    PRIMARY KEY (responsavel_id, aluno_id)
  );

  CREATE TABLE IF NOT EXISTS eventos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    utc            INTEGER NOT NULL,
    user_id        TEXT,
    responsavel_id INTEGER,
    liberado       INTEGER NOT NULL,
    metodo         INTEGER,
    erro           INTEGER,
    origem         TEXT NOT NULL,
    foto_evento    TEXT,
    criado_em      TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (utc, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_eventos_utc ON eventos(utc);

  -- Fila de retirada exibida no painel. Sai da fila com o check manual "entregue".
  CREATE TABLE IF NOT EXISTS fila_retirada (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    responsavel_id INTEGER NOT NULL REFERENCES responsaveis(id) ON DELETE CASCADE,
    evento_id      INTEGER,
    chegada        TEXT NOT NULL,
    status         TEXT NOT NULL DEFAULT 'aguardando', -- aguardando | entregue
    entregue_em    TEXT,
    observacao     TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_fila_chegada ON fila_retirada(chegada);

  CREATE TABLE IF NOT EXISTS estado (
    chave TEXT PRIMARY KEY,
    valor TEXT
  );
`);

// Migração: pessoas cadastradas no leitor podem ser responsáveis ou funcionários;
// cada uma define em quais dispositivos tem acesso (NULL = todos, inclusive futuros).
{
  const cols = db.prepare('PRAGMA table_info(responsaveis)').all().map((c) => c.name);
  if (!cols.includes('tipo')) db.exec("ALTER TABLE responsaveis ADD COLUMN tipo TEXT NOT NULL DEFAULT 'responsavel'");
  if (!cols.includes('cargo')) db.exec('ALTER TABLE responsaveis ADD COLUMN cargo TEXT');
  // Funcionário: interno ou prestador de serviço (os já cadastrados viram internos)
  if (!cols.includes('vinculo')) {
    db.exec('ALTER TABLE responsaveis ADD COLUMN vinculo TEXT');
    db.exec("UPDATE responsaveis SET vinculo = 'interno' WHERE tipo = 'funcionario'");
  }
  if (!cols.includes('dispositivos')) db.exec('ALTER TABLE responsaveis ADD COLUMN dispositivos TEXT');
  // LGPD: data em que o termo de consentimento (foto/biometria) foi registrado
  if (!cols.includes('consentimento_em')) db.exec('ALTER TABLE responsaveis ADD COLUMN consentimento_em TEXT');
}

// Migração: horários próprios de entrada e saída do aluno (saída vazia = a da turma) e do funcionário (jornada).
{
  const a = db.prepare('PRAGMA table_info(alunos)').all().map((c) => c.name);
  if (!a.includes('horario_entrada')) db.exec('ALTER TABLE alunos ADD COLUMN horario_entrada TEXT');
  if (!a.includes('horario_saida')) db.exec('ALTER TABLE alunos ADD COLUMN horario_saida TEXT');
  const r = db.prepare('PRAGMA table_info(responsaveis)').all().map((c) => c.name);
  if (!r.includes('horario_entrada')) db.exec('ALTER TABLE responsaveis ADD COLUMN horario_entrada TEXT');
  if (!r.includes('horario_saida')) db.exec('ALTER TABLE responsaveis ADD COLUMN horario_saida TEXT');
}

// Migração: CPF do aluno (obrigatório nos cadastros novos e nas edições).
{
  const a = db.prepare('PRAGMA table_info(alunos)').all().map((c) => c.name);
  if (!a.includes('cpf')) db.exec('ALTER TABLE alunos ADD COLUMN cpf TEXT');
}

// Migração: contraturno opcional do aluno (turma extra em alguns dias da semana, com horários próprios opcionais).
{
  const a = db.prepare('PRAGMA table_info(alunos)').all().map((c) => c.name);
  if (!a.includes('contraturno_turma_id')) db.exec('ALTER TABLE alunos ADD COLUMN contraturno_turma_id INTEGER');
  if (!a.includes('contraturno_dias')) db.exec('ALTER TABLE alunos ADD COLUMN contraturno_dias TEXT');
  if (!a.includes('contraturno_entrada')) db.exec('ALTER TABLE alunos ADD COLUMN contraturno_entrada TEXT');
  if (!a.includes('contraturno_saida')) db.exec('ALTER TABLE alunos ADD COLUMN contraturno_saida TEXT');
}

// Migração: horário de saída próprio da turma (vazio = padrão do período) e atraso gravado na chegada.
{
  const t = db.prepare('PRAGMA table_info(turmas)').all().map((c) => c.name);
  if (!t.includes('horario_saida')) db.exec('ALTER TABLE turmas ADD COLUMN horario_saida TEXT');
  const f = db.prepare('PRAGMA table_info(fila_retirada)').all().map((c) => c.name);
  if (!f.includes('atraso_min')) db.exec('ALTER TABLE fila_retirada ADD COLUMN atraso_min INTEGER'); // null = sem horário; 0 = no horário
  if (!f.includes('saida_prevista')) db.exec('ALTER TABLE fila_retirada ADD COLUMN saida_prevista TEXT');
  // Situação em relação ao horário do aluno: movimento (entrega|retirada), situação (adiantado|no_horario|atrasado),
  // diferença em minutos (chegada − previsto) e o horário previsto usado.
  if (!f.includes('movimento')) {
    db.exec(`ALTER TABLE fila_retirada ADD COLUMN movimento TEXT;
      ALTER TABLE fila_retirada ADD COLUMN situacao TEXT;
      ALTER TABLE fila_retirada ADD COLUMN diferenca_min INTEGER;
      ALTER TABLE fila_retirada ADD COLUMN horario_previsto TEXT;`);
    // Registros antigos (só tinham atraso): viram retiradas "atrasado" ou "no horário"
    db.exec(`UPDATE fila_retirada SET movimento = 'retirada', horario_previsto = saida_prevista,
      situacao = CASE WHEN atraso_min > 0 THEN 'atrasado' ELSE 'no_horario' END,
      diferenca_min = CASE WHEN atraso_min > 0 THEN atraso_min END WHERE atraso_min IS NOT NULL`);
  }
  // Recados: "Conferir na saída" da observação digitada no card de entrega, e quem corrigiu o tipo da passagem.
  if (!f.includes('obs_conferir')) db.exec('ALTER TABLE fila_retirada ADD COLUMN obs_conferir INTEGER NOT NULL DEFAULT 0');
  if (!f.includes('movimento_corrigido_por')) db.exec('ALTER TABLE fila_retirada ADD COLUMN movimento_corrigido_por TEXT');
  // Atraso de cada aluno na retirada ({"alunoId": minutos}; 0 = sem atraso): o relatório "por aluno" não culpa um irmão pontual
  if (!f.includes('atraso_alunos')) db.exec('ALTER TABLE fila_retirada ADD COLUMN atraso_alunos TEXT');
}

export function getEstado(chave, padrao = null) {
  const r = db.prepare('SELECT valor FROM estado WHERE chave = ?').get(chave);
  return r ? r.valor : padrao;
}

export function setEstado(chave, valor) {
  db.prepare('INSERT INTO estado (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor')
    .run(chave, String(valor));
}
