PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS clientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  whatsapp TEXT,
  email TEXT,
  endereco TEXT,
  data_cadastro TEXT NOT NULL DEFAULT (date('now')),
  observacoes TEXT,
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS veiculos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
  marca TEXT NOT NULL,
  modelo TEXT NOT NULL,
  ano_fabricacao INTEGER,
  ano_modelo INTEGER,
  placa TEXT NOT NULL UNIQUE,
  cor TEXT,
  quilometragem INTEGER DEFAULT 0,
  combustivel TEXT,
  imagem_path TEXT,
  imagem_dados BLOB,
  imagem_mime TEXT,
  imagem_origem TEXT DEFAULT 'padrao',
  principal INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agendamentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
  veiculo_id INTEGER REFERENCES veiculos(id) ON DELETE SET NULL,
  servico_solicitado TEXT NOT NULL,
  data TEXT NOT NULL,
  horario TEXT NOT NULL,
  duracao INTEGER DEFAULT 60,
  observacoes TEXT,
  status TEXT DEFAULT 'Agendado',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tarefas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
  veiculo_id INTEGER REFERENCES veiculos(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  descricao TEXT,
  prioridade TEXT DEFAULT 'Média',
  status TEXT DEFAULT 'A fazer',
  data_prevista TEXT,
  responsavel TEXT,
  observacoes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS atendimentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
  veiculo_id INTEGER REFERENCES veiculos(id) ON DELETE SET NULL,
  descricao TEXT NOT NULL,
  data TEXT DEFAULT (datetime('now')),
  observacoes TEXT
);

CREATE TABLE IF NOT EXISTS ordens_servico (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
  veiculo_id INTEGER REFERENCES veiculos(id) ON DELETE SET NULL,
  numero TEXT NOT NULL UNIQUE,
  status TEXT DEFAULT 'Em andamento',
  data_abertura TEXT DEFAULT (date('now')),
  data_finalizacao TEXT,
  observacoes TEXT
);

CREATE TABLE IF NOT EXISTS historico_alteracoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entidade TEXT NOT NULL,
  entidade_id INTEGER,
  acao TEXT NOT NULL,
  descricao TEXT,
  data_alteracao TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS configuracoes (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notas_servico (
  id_nota INTEGER PRIMARY KEY AUTOINCREMENT,
  numero_nota TEXT NOT NULL UNIQUE,
  id_cliente INTEGER REFERENCES clientes(id) ON DELETE RESTRICT,
  id_veiculo INTEGER REFERENCES veiculos(id) ON DELETE RESTRICT,
  cliente_nome_snapshot TEXT NOT NULL,
  cliente_telefone_snapshot TEXT,
  cliente_documento_snapshot TEXT,
  veiculo_marca_snapshot TEXT,
  veiculo_modelo_snapshot TEXT,
  veiculo_placa_snapshot TEXT,
  veiculo_cor_snapshot TEXT,
  veiculo_ano_fabricacao_snapshot INTEGER,
  veiculo_ano_modelo_snapshot INTEGER,
  veiculo_quilometragem_snapshot INTEGER,
  data_servico TEXT NOT NULL DEFAULT (date('now')),
  data_emissao TEXT NOT NULL DEFAULT (datetime('now')),
  descricao_servico TEXT NOT NULL,
  pecas_utilizadas TEXT,
  valor_pecas REAL NOT NULL DEFAULT 0 CHECK (valor_pecas >= 0),
  valor_mao_obra REAL NOT NULL DEFAULT 0 CHECK (valor_mao_obra >= 0),
  valor_total REAL NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  observacoes TEXT,
  responsavel TEXT,
  status TEXT NOT NULL DEFAULT 'Emitida'
    CHECK (status IN ('Rascunho', 'Emitida', 'Cancelada', 'Arquivada')),
  motivo_cancelamento TEXT,
  status_pagamento TEXT NOT NULL DEFAULT 'A pagar'
    CHECK (status_pagamento IN ('Pago', 'A pagar')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_sequences (
  name TEXT PRIMARY KEY,
  next_value INTEGER NOT NULL
);

INSERT OR IGNORE INTO app_sequences(name, next_value) VALUES ('notas_servico', 1);

CREATE INDEX IF NOT EXISTS idx_veiculos_cliente ON veiculos(cliente_id);
CREATE INDEX IF NOT EXISTS idx_agendamentos_data ON agendamentos(data, horario);
CREATE INDEX IF NOT EXISTS idx_tarefas_status ON tarefas(status);
CREATE INDEX IF NOT EXISTS idx_notas_servico_cliente ON notas_servico(id_cliente);
CREATE INDEX IF NOT EXISTS idx_notas_servico_veiculo ON notas_servico(id_veiculo);
CREATE INDEX IF NOT EXISTS idx_notas_servico_data ON notas_servico(data_servico DESC, id_nota DESC);
CREATE INDEX IF NOT EXISTS idx_notas_servico_status ON notas_servico(status);
CREATE INDEX IF NOT EXISTS idx_notas_servico_placa ON notas_servico(veiculo_placa_snapshot);
