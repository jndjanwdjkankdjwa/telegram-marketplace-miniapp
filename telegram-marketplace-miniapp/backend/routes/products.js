const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// ---------------------------------------------------------------------------
// Configurazione upload foto prodotto
// ---------------------------------------------------------------------------
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `${Date.now()}_${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Il file deve essere un\'immagine.'));
    }
    cb(null, true);
  },
});

function buildPublicUrl(req, filename) {
  const base = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
  return `${base}/uploads/${filename}`;
}

// ---------------------------------------------------------------------------
// GET /api/products -> lista pubblica, con filtri opzionali
// query: ?sellerId=&search=
// ---------------------------------------------------------------------------
router.get('/', (req, res) => {
  const { sellerId, search } = req.query;

  let sql = `
    SELECT p.*, s.shop_name, s.contact AS seller_contact
    FROM products p
    JOIN sellers s ON s.id = p.seller_id
    WHERE 1 = 1
  `;
  const params = [];

  if (sellerId) {
    sql += ' AND p.seller_id = ?';
    params.push(sellerId);
  }
  if (search) {
    sql += ' AND (p.name LIKE ? OR p.description LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }

  sql += ' ORDER BY p.created_at DESC';

  const products = db.prepare(sql).all(...params);
  res.json({ products });
});

// ---------------------------------------------------------------------------
// GET /api/products/:id -> dettaglio prodotto + recensioni
// ---------------------------------------------------------------------------
router.get('/:id', (req, res) => {
  const product = db
    .prepare(
      `SELECT p.*, s.shop_name, s.contact AS seller_contact
       FROM products p JOIN sellers s ON s.id = p.seller_id
       WHERE p.id = ?`
    )
    .get(req.params.id);

  if (!product) return res.status(404).json({ error: 'Prodotto non trovato.' });

  const reviews = db
    .prepare('SELECT id, rating, comment, client_name, created_at FROM reviews WHERE product_id = ? ORDER BY created_at DESC')
    .all(req.params.id);

  res.json({ product, reviews });
});

// ---------------------------------------------------------------------------
// POST /api/products -> crea un prodotto (venditore autenticato), multipart/form-data
// campi: name, description, price, contact, photo(file)
// ---------------------------------------------------------------------------
router.post('/', authMiddleware, upload.single('photo'), (req, res) => {
  const { name, description, price, contact } = req.body;

  if (!name || price === undefined || !contact) {
    return res.status(400).json({ error: 'name, price e contact sono obbligatori.' });
  }
  const numericPrice = parseFloat(price);
  if (Number.isNaN(numericPrice) || numericPrice < 0) {
    return res.status(400).json({ error: 'price deve essere un numero valido.' });
  }

  const photoUrl = req.file ? buildPublicUrl(req, req.file.filename) : null;

  const result = db
    .prepare(
      `INSERT INTO products (seller_id, name, description, price, photo_url, contact)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.sellerId, name, description || '', numericPrice, photoUrl, contact);

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ product });
});

// ---------------------------------------------------------------------------
// PUT /api/products/:id -> modifica prodotto (solo proprietario)
// ---------------------------------------------------------------------------
router.put('/:id', authMiddleware, upload.single('photo'), (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).json({ error: 'Prodotto non trovato.' });
  if (product.seller_id !== req.sellerId) {
    return res.status(403).json({ error: 'Non sei il proprietario di questo prodotto.' });
  }

  const { name, description, price, contact } = req.body;
  const photoUrl = req.file ? buildPublicUrl(req, req.file.filename) : product.photo_url;
  const numericPrice = price !== undefined ? parseFloat(price) : product.price;

  db.prepare(
    `UPDATE products SET name = ?, description = ?, price = ?, contact = ?, photo_url = ?
     WHERE id = ?`
  ).run(
    name || product.name,
    description !== undefined ? description : product.description,
    Number.isNaN(numericPrice) ? product.price : numericPrice,
    contact || product.contact,
    photoUrl,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  res.json({ product: updated });
});

// ---------------------------------------------------------------------------
// DELETE /api/products/:id -> elimina prodotto (solo proprietario)
// ---------------------------------------------------------------------------
router.delete('/:id', authMiddleware, (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).json({ error: 'Prodotto non trovato.' });
  if (product.seller_id !== req.sellerId) {
    return res.status(403).json({ error: 'Non sei il proprietario di questo prodotto.' });
  }
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
