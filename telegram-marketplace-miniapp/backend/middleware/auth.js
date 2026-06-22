const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me';

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Token mancante. Effettua il login come venditore.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.sellerId = payload.sellerId;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token non valido o scaduto.' });
  }
}

module.exports = { authMiddleware, JWT_SECRET };
