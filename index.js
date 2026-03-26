require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('railway')
    ? { rejectUnauthorized: false }
    : false
});

// ─── DB INIT ────────────────────────────────────────────────
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cars (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL
    );
  `);
  console.log('DB ready');
}

// ─── HEALTH ─────────────────────────────────────────────────
app.get('/', (req, res) => res.json({ ok: true, service: 'SpeedBun API' }));

// ─── CARS ────────────────────────────────────────────────────
// GET all cars
app.get('/cars', async (req, res) => {
  try {
    const result = await pool.query('SELECT data FROM cars ORDER BY (data->>\'order\')::int ASC NULLS LAST, id ASC');
    res.json(result.rows.map(r => r.data));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// PUT upsert a car
app.put('/cars/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const data = { ...req.body, id };
    await pool.query(
      'INSERT INTO cars (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2',
      [id, JSON.stringify(data)]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE a car
app.delete('/cars/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM cars WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── REVIEWS ─────────────────────────────────────────────────
// GET all reviews
app.get('/reviews', async (req, res) => {
  try {
    const result = await pool.query('SELECT data FROM reviews ORDER BY id ASC');
    res.json(result.rows.map(r => r.data));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// PUT upsert a review
app.put('/reviews/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const data = { ...req.body, id };
    await pool.query(
      'INSERT INTO reviews (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2',
      [id, JSON.stringify(data)]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE a review
app.delete('/reviews/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM reviews WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── SETTINGS (featured picks, editable text, heroImgData) ───
// GET a setting
app.get('/settings/:key', async (req, res) => {
  try {
    const result = await pool.query('SELECT value FROM settings WHERE key = $1', [req.params.key]);
    if (result.rows.length === 0) return res.json(null);
    res.json(result.rows[0].value);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// PUT upsert a setting
app.put('/settings/:key', async (req, res) => {
  try {
    const { key } = req.params;
    const value = req.body;
    await pool.query(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2',
      [key, JSON.stringify(value)]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── SEED default data if DB is empty ───────────────────────
app.post('/seed', async (req, res) => {
  try {
    const existing = await pool.query('SELECT COUNT(*) FROM cars');
    if (parseInt(existing.rows[0].count) > 0) {
      return res.json({ ok: true, message: 'Already seeded' });
    }
    const { cars, reviews, settings } = req.body;
    for (const car of (cars || [])) {
      await pool.query(
        'INSERT INTO cars (id, data) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [String(car.id), JSON.stringify(car)]
      );
    }
    for (const review of (reviews || [])) {
      await pool.query(
        'INSERT INTO reviews (id, data) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [String(review.id), JSON.stringify(review)]
      );
    }
    for (const [key, value] of Object.entries(settings || {})) {
      await pool.query(
        'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
        [key, JSON.stringify(value)]
      );
    }
    res.json({ ok: true, message: 'Seeded' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 3000;
initDB().then(() => {
  app.listen(PORT, () => console.log(`SpeedBun API running on port ${PORT}`));
}).catch(e => {
  console.error('DB init failed:', e.message);
  process.exit(1);
});
