const path = require('path');
// Usiamo il modulo nativo node:sqlite (incluso in Node.js >= 22.5, nessuna
// dipendenza esterna da compilare). E' contrassegnato come "experimental"
// da Node ma e' stabile per l'uso in questa app.
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(__dirname, 'marketplace.sqlite');
const raw = new DatabaseSync(dbPath);
raw.exec('PRAGMA journal_mode = WAL;');
raw.exec('PRAGMA foreign_keys = ON;');

// ---------------------------------------------------------------------------
// Piccolo adattatore con la stessa API "comoda" di better-sqlite3
// (db.prepare(sql).run/get/all(...params), db.exec(sql), db.transaction(fn))
// cosi' il resto del codice resta identico e leggibile.
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

db.exec(`
CREATE TABLE IF NOT EXISTS sellers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  shop_name     TEXT NOT NULL,
  contact       TEXT NOT NULL,
  telegram_id   TEXT,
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

CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);
CREATE INDEX IF NOT EXISTS idx_codes_seller ON purchase_codes(seller_id);
`);

module.exports = db;
