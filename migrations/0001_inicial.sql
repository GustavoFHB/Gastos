-- Configurações (PIN etc.)
CREATE TABLE config (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

-- Cada gasto ou entrada. Valores sempre em centavos.
CREATE TABLE lancamentos (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('gasto', 'entrada')),
  valor INTEGER NOT NULL,
  categoria TEXT NOT NULL,
  forma TEXT NOT NULL,          -- credito, debito, pix, transferencia, dinheiro
  data TEXT NOT NULL,           -- YYYY-MM-DD (dia da compra)
  descricao TEXT,
  parcelas INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_lanc_data ON lancamentos(data);

-- Parcelas das compras no crédito (uma linha por parcela).
-- mes = mês em que a parcela conta como gasto; fatura = mês de vencimento da fatura.
CREATE TABLE parcelas (
  id INTEGER PRIMARY KEY,
  lancamento_id INTEGER NOT NULL REFERENCES lancamentos(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL,
  valor INTEGER NOT NULL,
  mes TEXT NOT NULL,
  fatura TEXT NOT NULL
);
CREATE INDEX idx_parc_fatura ON parcelas(fatura);
CREATE INDEX idx_parc_mes ON parcelas(mes);

-- Pagamentos feitos em cada fatura (você paga em partes).
CREATE TABLE pagamentos_fatura (
  id INTEGER PRIMARY KEY,
  fatura TEXT NOT NULL,
  data TEXT NOT NULL,
  valor INTEGER NOT NULL,
  criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_pag_fatura ON pagamentos_fatura(fatura);

CREATE TABLE tentativas_login (
  id INTEGER PRIMARY KEY,
  quando TEXT NOT NULL
);
