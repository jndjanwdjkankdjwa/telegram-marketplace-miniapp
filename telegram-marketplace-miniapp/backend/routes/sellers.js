const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// Genera un codice alfanumerico leggibile (es. "AB12CD34") usando crypto nativo,
// evitando dipendenze esterne come nanoid.
function generateReadableCode(length = 8) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // niente 0/O/1/I per evitare ambiguita'
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

// GET /api/sellers/me -> profilo venditore loggato
router.get('/me', authMiddleware, (req, res) => {
  const seller = db
    .prepare('SELECT id, username, shop_name, contact, telegram_id, created_at FROM sellers WHERE id = ?')
    .get(req.sellerId);
  if (!seller) return res.status(404).json({ error: 'Venditore non trovato.' });
  res.json({ seller });
});

// GET /api/sellers/:id -> profilo pubblico di un venditore (per la vetrina)
router.get('/:id', (req, res) => {
  const seller = db
    .prepare('SELECT id, username, shop_name, contact, created_at FROM sellers WHERE id = ?')
    .get(req.params.id);
  if (!seller) return res.status(404).json({ error: 'Venditore non trovato.' });
  res.json({ seller });
});

// GET /api/sellers/me/products -> prodotti del venditore loggato
router.get('/me/products', authMiddleware, (req, res) => {
  const products = db
    .prepare('SELECT * FROM products WHERE seller_id = ? ORDER BY created_at DESC')
    .all(req.sellerId);
  res.json({ products });
});

// POST /api/sellers/me/codes -> genera un codice-acquisto da consegnare al cliente
// body: { productId } (opzionale: se omesso il codice vale per qualsiasi prodotto del venditore)
router.post('/me/codes', authMiddleware, (req, res) => {
  const { productId } = req.body;

  if (productId) {
    const product = db
      .prepare('SELECT id FROM products WHERE id = ? AND seller_id = ?')
      .get(productId, req.sellerId);
    if (!product) {
      return res.status(404).json({ error: 'Prodotto non trovato per questo venditore.' });
    }
  }

  let code;
  // garantisce unicita' del codice
  do {
    code = generateReadableCode(8);
  } while (db.prepare('SELECT id FROM purchase_codes WHERE code = ?').get(code));

  const result = db
    .prepare('INSERT INTO purchase_codes (code, seller_id, product_id) VALUES (?, ?, ?)')
    .run(code, req.sellerId, productId || null);

  const created = db.prepare('SELECT * FROM purchase_codes WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ code: created });
});

// GET /api/sellers/me/codes -> lista codici generati dal venditore (usati e non usati)
router.get('/me/codes', authMiddleware, (req, res) => {
  const codes = db
    .prepare(
      `SELECT pc.*, p.name AS product_name
       FROM purchase_codes pc
       LEFT JOIN products p ON p.id = pc.product_id
       WHERE pc.seller_id = ?
       ORDER BY pc.created_at DESC`
    )
    .all(req.sellerId);
  res.json({ codes });
});

module.exports = router;
