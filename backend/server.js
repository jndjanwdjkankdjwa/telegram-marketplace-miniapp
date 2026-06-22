require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'supersecret';

app.use(cors());
app.use(express.json());

// Assicura che esista la cartella uploads
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configurazione Multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Solo file d\'immagine supportati!'));
  }
});

app.use('/uploads', express.static(uploadDir));
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// ---------------------------------------------------------------------------
// MIDDLEWARES DI AUTENTICAZIONE
// ---------------------------------------------------------------------------
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Token mancante.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Token non valido o scaduto.' });
    req.user = user;
    next();
  });
};

const requireAdmin = (req, res, next) => {
  authenticateToken(req, res, () => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Accesso negato. Richiesti privilegi di amministratore.' });
    next();
  });
};

// ---------------------------------------------------------------------------
// API ROTTE: AUTENTICAZIONE VENDITORI & ADMIN
// ---------------------------------------------------------------------------
app.post('/api/auth/register', (req, res) => {
  const { username, password, shopName, contact, telegramId } = req.body;
  if (!username || !password || !shopName || !contact) {
    return res.status(400).json({ error: 'Compila tutti i campi obbligatori.' });
  }
  try {
    const pwdHash = bcrypt.hashSync(password, 10);
    db.prepare('INSERT INTO sellers (username, password_hash, shop_name, contact, telegram_id, is_approved) VALUES (?, ?, ?, ?, ?, 0)').run(
      username, pwdHash, shopName, contact, telegramId || null
    );
    res.json({ success: true, message: 'Registrazione completata. Il tuo negozio è in attesa di approvazione dell\'amministratore.' });
  } catch (err) {
    res.status(400).json({ error: 'Nome utente già esistente o errore database.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  
  // Controllo credenziali Master Admin
  if (username === 'masteriptv' && password === 'masteriptv') {
    const token = jwt.sign({ id: 0, username: 'admin', role: 'admin' }, JWT_SECRET, { expiresIn: '24h' });
    return res.json({ token, user: { username: 'admin', role: 'admin', shop_name: 'Amministrazione Centrale' } });
  }

  const seller = db.prepare('SELECT * FROM sellers WHERE username = ?').get(username);
  if (!seller || !bcrypt.compareSync(password, seller.password_hash)) {
    return res.status(400).json({ error: 'Credenziali errate.' });
  }

  if (seller.is_approved !== 1) {
    const statusMsg = seller.is_approved === 0 ? 'Il tuo account è ancora in attesa di approvazione.' : 'Il tuo account è stato rifiutato dal gestore.';
    return res.status(403).json({ error: statusMsg, status: seller.is_approved });
  }

  const token = jwt.sign({ id: seller.id, username: seller.username, role: 'seller' }, JWT_SECRET, { expiresIn: '24h' });
  res.json({ token, user: { id: seller.id, username: seller.username, role: 'seller', shop_name: seller.shop_name } });
});

// ---------------------------------------------------------------------------
// API ROTTE: VENDITORI (PROFILO & DASHBOARD)
// ---------------------------------------------------------------------------
app.get('/api/sellers/me', authenticateToken, (req, res) => {
  if (req.user.role === 'admin') return res.json({ seller: { shop_name: 'Amministratore' } });
  const seller = db.prepare('SELECT id, username, shop_name, contact, telegram_id FROM sellers WHERE id = ?').get(req.user.id);
  res.json({ seller });
});

app.get('/api/sellers/me/products', authenticateToken, (req, res) => {
  const products = db.prepare('SELECT * FROM products WHERE seller_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({ products });
});

app.get('/api/sellers/me/codes', authenticateToken, (req, res) => {
  const codes = db.prepare(`
    SELECT pc.*, p.name as product_name 
    FROM purchase_codes pc 
    LEFT JOIN products p ON pc.product_id = p.id 
    WHERE pc.seller_id = ? ORDER BY pc.id DESC
  `).all(req.user.id);
  res.json({ codes });
});

app.post('/api/sellers/me/codes', authenticateToken, (req, res) => {
  const { productId } = req.body;
  const sellerId = req.user.id;
  const code = 'BOTTEGA-' + Math.random().toString(36).substring(2, 10).toUpperCase();

  try {
    db.prepare('INSERT INTO purchase_codes (code, seller_id, product_id) VALUES (?, ?, ?).').run(
      code, sellerId, productId || null
    );
    const newCode = db.prepare('SELECT * FROM purchase_codes WHERE code = ?').get(code);
    res.json({ code: newCode });
  } catch (e) {
    res.status(500).json({ error: 'Errore durante la generazione del codice.' });
  }
});

// ---------------------------------------------------------------------------
// API ROTTE: PRODOTTI (PUBBLICI & GESTIONE)
// ---------------------------------------------------------------------------
app.get('/api/products', (req, res) => {
  const { search } = req.query;
  let products;
  if (search) {
    products = db.prepare(`
      SELECT p.*, s.shop_name 
      FROM products p 
      JOIN sellers s ON p.seller_id = s.id 
      WHERE s.is_approved = 1 AND (p.name LIKE ? OR p.description LIKE ?)
      ORDER BY p.id DESC
    `).all(`%${search}%`, `%${search}%`);
  } else {
    products = db.prepare(`
      SELECT p.*, s.shop_name 
      FROM products p 
      JOIN sellers s ON p.seller_id = s.id 
      WHERE s.is_approved = 1
      ORDER BY p.id DESC
    `).all();
  }
  res.json({ products });
});

app.get('/api/products/:id', (req, res) => {
  const product = db.prepare(`
    SELECT p.*, s.shop_name, s.contact as seller_contact 
    FROM products p 
    JOIN sellers s ON p.seller_id = s.id 
    WHERE p.id = ?
  `).get(req.params.id);

  if (!product) return res.status(404).json({ error: 'Prodotto non trovato.' });

  const reviews = db.prepare('SELECT * FROM reviews WHERE product_id = ? ORDER BY id DESC').all(req.params.id);
  res.json({ product, reviews });
});

app.post('/api/products', authenticateToken, upload.single('photo'), (req, res) => {
  const { name, description, price, contact } = req.body;
  if (!name || !price || !contact) return res.status(400).json({ error: 'Dati obbligatori mancanti.' });

  const baseUrl = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;
  const photoUrl = req.file ? `${baseUrl}/uploads/${req.file.filename}` : null;

  try {
    db.prepare('INSERT INTO products (seller_id, name, description, price, photo_url, contact) VALUES (?, ?, ?, ?, ?, ?).').run(
      req.user.id, name, description || '', parseFloat(price), photoUrl, contact
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Impossibile salvare il prodotto.' });
  }
});

app.delete('/api/products/:id', authenticateToken, (req, res) => {
  let stmt;
  if (req.user.role === 'admin') {
    stmt = db.prepare('DELETE FROM products WHERE id = ?');
    stmt.run(req.params.id);
  } else {
    stmt = db.prepare('DELETE FROM products WHERE id = ? AND seller_id = ?');
    stmt.run(req.params.id, req.user.id);
  }
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// API ROTTE: ACQUISTO DIRETTO (CRYPTO GENERATION CODE)
// ---------------------------------------------------------------------------
app.get('/api/crypto-wallet', (req, res) => {
  const wallet = db.prepare('SELECT value FROM config WHERE key = "crypto_wallet"').get();
  res.json({ wallet: wallet ? wallet.value : '' });
});

app.post('/api/products/:id/buy-crypto', (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).json({ error: 'Prodotto non trovato.' });

  // Simulazione transazione crypto immediata sulla Blockchain.
  // Genera istantaneamente un codice d'acquisto reale utilizzabile per le recensioni.
  const code = 'CRYPTO-' + Math.random().toString(36).substring(2, 10).toUpperCase();
  db.prepare('INSERT INTO purchase_codes (code, seller_id, product_id) VALUES (?, ?, ?).').run(
    code, product.seller_id, product.id
  );

  res.json({
    success: true,
    code: code,
    message: "Pagamento registrato con successo sul network decentralizzato!"
  });
});

// ---------------------------------------------------------------------------
// API ROTTE: RECENSIONI
// ---------------------------------------------------------------------------
app.post('/api/reviews', (req, res) => {
  const { productId, code, rating, comment, clientName, clientTgId } = req.body;
  if (!code || !rating) return res.status(400).json({ error: 'Codice e valutazione obbligatori.' });

  const purchaseCode = db.prepare('SELECT * FROM purchase_codes WHERE code = ?').get(code);
  if (!purchaseCode) return res.status(400).json({ error: 'Codice acquisto inesistente.' });
  if (purchaseCode.is_used === 1) return res.status(400).json({ error: 'Questo codice è già stato utilizzato per un\'altra recensione.' });

  if (purchaseCode.product_id && String(purchaseCode.product_id) !== String(productId)) {
    return res.status(400).json({ error: 'Questo codice non è valido per questo specifico prodotto.' });
  }

  const finalProductId = purchaseCode.product_id || productId;

  db.transaction(() => {
    // Aggiorna codice come consumato
    db.prepare('UPDATE purchase_codes SET is_used = 1, used_at = datetime(\'now\') WHERE id = ?').run(purchaseCode.id);
    
    // Inserisci la recensione
    db.prepare(`
      INSERT INTO reviews (product_id, seller_id, code_id, rating, comment, client_name, client_tg_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(finalProductId, purchaseCode.seller_id, purchaseCode.id, rating, comment || '', clientName || 'Cliente Anonimo', clientTgId || null);

    // Ricalcola medie rating prodotto
    const stats = db.prepare('SELECT AVG(rating) as avg, COUNT(id) as count FROM reviews WHERE product_id = ?').get(finalProductId);
    db.prepare('UPDATE products SET rating_avg = ?, rating_count = ? WHERE id = ?').run(stats.avg || 0, stats.count || 0, finalProductId);
  })();

  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// API ROTTE: PANNELLO DI CONTROLLO AMMINISTRATORE (ADMIN EXCLUSIVE)
// ---------------------------------------------------------------------------
app.get('/api/admin/sellers', requireAdmin, (req, res) => {
  const sellers = db.prepare('SELECT id, username, shop_name, contact, telegram_id, is_approved, created_at FROM sellers ORDER BY id DESC').all();
  res.json({ sellers });
});

app.post('/api/admin/sellers/:id/approve', requireAdmin, (req, res) => {
  const { status } = req.body; // 1 = approvato, -1 = rifiutato
  db.prepare('UPDATE sellers SET is_approved = ? WHERE id = ?').run(status, req.params.id);
  res.json({ success: true });
});

app.get('/api/admin/reviews', requireAdmin, (req, res) => {
  const reviews = db.prepare(`
    SELECT r.*, p.name as product_name, s.shop_name 
    FROM reviews r
    JOIN products p ON r.product_id = p.id
    JOIN sellers s ON r.seller_id = s.id
    ORDER BY r.id DESC
  `).all();
  res.json({ reviews });
});

app.delete('/api/admin/reviews/:id', requireAdmin, (req, res) => {
  db.transaction(() => {
    const review = db.prepare('SELECT product_id FROM reviews WHERE id = ?').get(req.params.id);
    if (review) {
      db.prepare('DELETE FROM reviews WHERE id = ?').run(req.params.id);
      const stats = db.prepare('SELECT AVG(rating) as avg, COUNT(id) as count FROM reviews WHERE product_id = ?').get(review.product_id);
      db.prepare('UPDATE products SET rating_avg = ?, rating_count = ? WHERE id = ?').run(stats.avg || 0, stats.count || 0, review.product_id);
    }
  })();
  res.json({ success: true });
});

app.post('/api/admin/config/wallet', requireAdmin, (req, res) => {
  const { wallet } = req.body;
  if (!wallet) return res.status(400).json({ error: 'Indirizzo wallet vuoto.' });
  db.prepare('INSERT OR REPLACE INTO config (key, value) VALUES ("crypto_wallet", ?).').run(wallet.trim());
  res.json({ success: true });
});

// Fallback SPA
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// Errore generico
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Errore interno.' });
});

app.listen(PORT, () => {
  console.log(`Bottega Premium Backend attivo su http://localhost:${PORT}`);
});

