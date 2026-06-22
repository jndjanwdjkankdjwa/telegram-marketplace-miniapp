require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const sellerRoutes = require('./routes/sellers');
const productRoutes = require('./routes/products');
const reviewRoutes = require('./routes/reviews');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// File statici: foto prodotto caricate
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Frontend (Telegram Mini App) servito come sito statico
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// API
app.use('/api/auth', authRoutes);
app.use('/api/sellers', sellerRoutes);
app.use('/api/products', productRoutes);
app.use('/api/reviews', reviewRoutes);

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// Fallback: qualsiasi rotta non-API restituisce l'index del frontend (SPA)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// Gestione errori multer / generici
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Errore interno del server.' });
});

app.listen(PORT, () => {
  console.log(`Marketplace backend in ascolto su http://localhost:${PORT}`);
});
