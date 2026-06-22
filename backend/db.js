const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(__dirname, 'marketplace.sqlite');
const raw = new DatabaseSync(dbPath);
raw.exec('PRAGMA journal_mode = WAL;');
raw.exec('PRAGMA foreign_keys = ON;');

const db = {
  exec: (sql) => raw.exec(sql),
  prepare: (sql) => {
    const stmt = raw.prepare(sql);
    return {
      run: (...params) => stmt.run(...params),
      get: (...params) => stmt.get(...params),
      all: (...params) => stmt.all(...params),
    };
  },
  transaction: (fn) => {
    return (...args) => {
      raw.exec('BEGIN');
      try {
        const result = fn(...args);
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    };
  },
};

// Configurazione Tabelle con stato approvazione venditori e configurazione globale crypto
db.exec(`
CREATE TABLE IF NOT EXISTS sellers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  shop_name     TEXT NOT NULL,
  contact       TEXT NOT NULL,
  telegram_id   TEXT,
  is_approved   INTEGER NOT NULL DEFAULT 0, -- 0 = In Attesa, 1 = Approvato, -1 = Rifiutato
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id     INTEGER NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  price         REAL NOT NULL DEFAULT 0,
  photo_url     TEXT,
  contact       TEXT NOT NULL DEFAULT '',
  rating_avg    REAL NOT NULL DEFAULT 0,
  rating_count  INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchase_codes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT UNIQUE NOT NULL,
  seller_id     INTEGER NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  product_id    INTEGER REFERENCES products(id) ON DELETE CASCADE,
  is_used       INTEGER NOT NULL DEFAULT 0,
  used_at       TEXT,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id      INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  seller_id       INTEGER NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  code_id         INTEGER NOT NULL REFERENCES purchase_codes(id),
  rating          INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment         TEXT NOT NULL DEFAULT '',
  client_name     TEXT NOT NULL DEFAULT 'Cliente anonimo',
  client_tg_id    TEXT,
  created_at      TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS config (
  key           TEXT PRIMARY KEY,
  value         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);
CREATE INDEX IF NOT EXISTS idx_codes_seller ON purchase_codes(seller_id);
`);

// Inizializza portafoglio crypto se vuoto
try {
  const hasWallet = db.prepare('SELECT value FROM config WHERE key = ?').get('crypto_wallet');
  if (!hasWallet) {
    const defaultWallet = process.env.DEFAULT_CRYPTO_WALLET || '0x71C7656EC7ab88b098defB751B7401B5f6d8976F';
    db.prepare('INSERT INTO config (key, value) VALUES (?, ?).').run('crypto_wallet', defaultWallet);
  }
} catch (e) {
  console.error("Errore inizializzazione configurazione wallet:", e);
}

module.exports = db;
