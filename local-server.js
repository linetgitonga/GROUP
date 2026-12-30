const express = require('express');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 8081;

const db = new Database(path.join(__dirname, 'yearbook.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    pick TEXT NOT NULL,
    voter TEXT DEFAULT 'anon',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS guestbook (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS signs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person TEXT NOT NULL,
    from_name TEXT DEFAULT 'Anonymous',
    message TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_signs_person ON signs(person);
  CREATE INDEX IF NOT EXISTS idx_votes_question ON votes(question);
`);

app.use(express.json());

// --- Votes ---
app.post('/api/vote', (req, res) => {
  const { question, pick, voter } = req.body;
  if (!question || !pick) return res.status(400).json({ error: 'question and pick required' });
  db.prepare('INSERT INTO votes (question, pick, voter) VALUES (?, ?, ?)').run(question, pick, voter || 'anon');
  res.json({ ok: true });
});

app.get('/api/votes', (req, res) => {
  const rows = db.prepare(`
    SELECT question, pick, COUNT(*) as count
    FROM votes GROUP BY question, pick
    ORDER BY question, count DESC
  `).all();
  res.json(rows);
});

app.get('/api/votes/:question', (req, res) => {
  const rows = db.prepare(`
    SELECT pick, COUNT(*) as count
    FROM votes WHERE question = ?
    GROUP BY pick ORDER BY count DESC
  `).all(req.params.question);
  res.json(rows);
});

// --- Guestbook ---
app.post('/api/guestbook', (req, res) => {
  const { name, message } = req.body || {};
  if (!name || !message) return res.status(400).json({ error: 'name and message required' });
  const cleanName = String(name).trim().slice(0, 100);
  const cleanMsg = String(message).trim().slice(0, 500);
  if (!cleanName || !cleanMsg) return res.status(400).json({ error: 'name and message required' });
  const info = db.prepare('INSERT INTO guestbook (name, message) VALUES (?, ?)').run(cleanName, cleanMsg);
  res.json({ ok: true, id: info.lastInsertRowid });
});

app.get('/api/guestbook', (req, res) => {
  const rows = db.prepare('SELECT id, name, message, created_at FROM guestbook ORDER BY id DESC LIMIT 200').all();
  res.json(rows);
});

// --- Signs (yearbook signatures per person) ---
app.post('/api/signs', (req, res) => {
  const { person, message, from } = req.body || {};
  if (!person || !message) return res.status(400).json({ error: 'person and message required' });
  const p = String(person).trim().slice(0, 120);
  const m = String(message).trim().slice(0, 500);
  const f = String(from || 'Anonymous').trim().slice(0, 100) || 'Anonymous';
  if (!p || !m) return res.status(400).json({ error: 'person and message required' });
  const info = db.prepare('INSERT INTO signs (person, from_name, message) VALUES (?, ?, ?)').run(p, f, m);
  const row = db.prepare('SELECT id, person, from_name as fromName, message, created_at, from_name as \"from\", message as text, created_at as time FROM signs WHERE id = ?').get(info.lastInsertRowid);
  res.json({ ok: true, entry: row });
});

app.get('/api/signs', (req, res) => {
  const person = (req.query.person || '').toString().trim();
  if (!person) return res.status(400).json({ error: 'person query required' });
  const rows = db.prepare('SELECT id, person, from_name as \"from\", from_name as fromName, message, message as text, created_at, created_at as time FROM signs WHERE lower(person) = lower(?) ORDER BY id DESC LIMIT 100').all(person);
  res.json(rows);
});

app.use(express.static(__dirname));

app.listen(PORT, () => {
  console.log(`Yearbook server running → http://localhost:${PORT}`);
});
