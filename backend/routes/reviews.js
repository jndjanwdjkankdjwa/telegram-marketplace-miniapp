const express = require('express');
const db = require('../db');

const router = express.Router();

// ---------------------------------------------------------------------------
// POST /api/reviews -> il cliente lascia una recensione usando un codice-acquisto
// body: { productId, code, rating (1-5), comment, clientName, clientTgId }
// Nessuna autenticazione richiesta: l'unica "chiave" e' il codice fornito dal venditore.
// ---------------------------------------------------------------------------
router.post('/', (req, res) => {
  const { productId, code, rating, comment, clientName, clientTgId } = req.body;

  if (!productId || !code || !rating) {
    return res.status(400).json({ error: 'productId, code e rating sono obbligatori.' });
  }
  const numericRating = parseInt(rating, 10);
  if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({ error: 'rating deve essere un intero tra 1 e 5.' });
  }

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Prodotto non trovato.' });

  const purchaseCode = db
    .prepare('SELECT * FROM purchase_codes WHERE code = ? AND seller_id = ?')
    .get(code.trim().toUpperCase(), product.seller_id);

  if (!purchaseCode) {
    return res.status(404).json({ error: 'Codice non valido per questo venditore.' });
  }
  if (purchaseCode.is_used) {
    return res.status(409).json({ error: 'Questo codice e\' gia\' stato utilizzato per una recensione.' });
  }
  // se il codice e' legato a un prodotto specifico, deve corrispondere
  if (purchaseCode.product_id && purchaseCode.product_id !== product.id) {
    return res.status(400).json({ error: 'Questo codice non e\' valido per questo prodotto.' });
  }

  const insertReview = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO reviews (product_id, seller_id, code_id, rating, comment, client_name, client_tg_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        product.id,
        product.seller_id,
        purchaseCode.id,
        numericRating,
        comment || '',
        clientName || 'Cliente anonimo',
        clientTgId || null
      );

    db.prepare('UPDATE purchase_codes SET is_used = 1, used_at = datetime(\'now\') WHERE id = ?').run(
      purchaseCode.id
    );

    // ricalcola media voti e contatore sul prodotto
    const stats = db
      .prepare('SELECT AVG(rating) AS avgRating, COUNT(*) AS cnt FROM reviews WHERE product_id = ?')
      .get(product.id);

    db.prepare('UPDATE products SET rating_avg = ?, rating_count = ? WHERE id = ?').run(
      Math.round(stats.avgRating * 100) / 100,
      stats.cnt,
      product.id
    );

    return result.lastInsertRowid;
  });

  const reviewId = insertReview();
  const review = db.prepare('SELECT * FROM reviews WHERE id = ?').get(reviewId);

  res.status(201).json({ review });
});

// GET /api/reviews/product/:productId -> tutte le recensioni di un prodotto
router.get('/product/:productId', (req, res) => {
  const reviews = db
    .prepare('SELECT id, rating, comment, client_name, created_at FROM reviews WHERE product_id = ? ORDER BY created_at DESC')
    .all(req.params.productId);
  res.json({ reviews });
});

module.exports = router;
