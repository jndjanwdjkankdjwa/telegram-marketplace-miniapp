const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/register  -> registra un nuovo venditore
router.post('/register', (req, res) => {
  const { username, password, shopName, contact, telegramId } = req.body;

  if (!username || !password || !shopName || !contact) {
    return res.status(400).json({ error: 'username, password, shopName e contact sono obbligatori.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'La password deve avere almeno 6 caratteri.' });
  }

  const existing = db.prepare('SELECT id FROM sellers WHERE username = ?').get(username);
  if (existing) {
    return res.status(409).json({ error: 'Username gia in uso.' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);

  const result = db
    .prepare(
      `INSERT INTO sellers (username, password_hash, shop_name, contact, telegram_id)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(username, passwordHash, shopName, contact, telegramId || null);

  const seller = db
    .prepare('SELECT id, username, shop_name, contact, telegram_id, created_at FROM sellers WHERE id = ?')
    .get(result.lastInsertRowid);

  const token = jwt.sign({ sellerId: seller.id }, JWT_SECRET, { expiresIn: '30d' });

  res.status(201).json({ token, seller });
});

// POST /api/auth/login -> login venditore esistente
router.post('/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'username e password sono obbligatori.' });
  }

  const seller = db.prepare('SELECT * FROM sellers WHERE username = ?').get(username);
  if (!seller) {
    return res.status(401).json({ error: 'Credenziali non valide.' });
  }

  const valid = bcrypt.compareSync(password, seller.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Credenziali non valide.' });
  }

  const token = jwt.sign({ sellerId: seller.id }, JWT_SECRET, { expiresIn: '30d' });

  delete seller.password_hash;
  res.json({ token, seller });
});

module.exports = router;
