const express = require('express');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 10000;

const rawFrontends = process.env.FRONTEND_URL || '';
const allowedOrigins = rawFrontends.split(',').map(s => s.trim()).filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (allowedOrigins.length === 0) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (origin.endsWith('.vercel.app')) return true;
  if (origin.includes('localhost') || origin.includes('127.0.0.1')) return true;
  return false;
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: '64kb' }));

const diskPath = process.env.RENDER_DISK_PATH;
let dbPath;
if (diskPath && fs.existsSync(diskPath)) {
  dbPath = path.join(diskPath, 'yearbook.db');
} else if (diskPath) {
  try { fs.mkdirSync(diskPath, { recursive: true }); dbPath = path.join(diskPath, 'yearbook.db'); }
  catch { dbPath = path.join(__dirname, 'yearbook.db'); }
} else {
  dbPath = path.join(__dirname, 'yearbook.db');
}

console.log('[render] DB:', dbPath, 'Frontends:', allowedOrigins.length ? allowedOrigins : '(all)');

const db = new Database(dbPath);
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

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'CS2026 yearbook API',
    endpoints: ['GET /api/guestbook','POST /api/guestbook','POST /api/vote','GET /api/votes','GET /api/votes/:question','GET /api/signs?person=...','POST /api/signs','GET /health']
  });
});
app.get('/health', (req, res) => res.json({ ok: true, time: new Date().toISOString(), dbExists: fs.existsSync(dbPath) }));

// votes
app.post('/api/vote', (req, res) => {
  const { question, pick, voter } = req.body || {};
  if (!question || !pick) return res.status(400).json({ error: 'question and pick required' });
  db.prepare('INSERT INTO votes (question, pick, voter) VALUES (?,?,?)').run(String(question).slice(0,200), String(pick).slice(0,120), String(voter||'anon').slice(0,100));
  res.json({ ok: true });
});
app.get('/api/votes', (req, res) => {
  const rows = db.prepare('SELECT question, pick, COUNT(*) as count FROM votes GROUP BY question, pick ORDER BY question, count DESC').all();
  res.json(rows);
});
app.get('/api/votes/:question', (req, res) => {
  const rows = db.prepare('SELECT pick, COUNT(*) as count FROM votes WHERE question=? GROUP BY pick ORDER BY count DESC').all(req.params.question);
  res.json(rows);
});

// guestbook
app.post('/api/guestbook', (req, res) => {
  const { name, message } = req.body || {};
  if (!name || !message) return res.status(400).json({ error: 'name and message required' });
  const n = String(name).trim().slice(0,100);
  const m = String(message).trim().slice(0,500);
  if (!n || !m) return res.status(400).json({ error: 'required' });
  const info = db.prepare('INSERT INTO guestbook (name,message) VALUES (?,?)').run(n,m);
  res.json({ ok: true, id: info.lastInsertRowid });
});
app.get('/api/guestbook', (req, res) => {
  const rows = db.prepare('SELECT id,name,message,created_at FROM guestbook ORDER BY id DESC LIMIT 200').all();
  res.json(rows);
});

// signs per person
app.post('/api/signs', (req, res) => {
  const { person, message, from } = req.body || {};
  if (!person || !message) return res.status(400).json({ error: 'person and message required' });
  const p = String(person).trim().slice(0,120);
  const m = String(message).trim().slice(0,500);
  const f = String(from||'Anonymous').trim().slice(0,100) || 'Anonymous';
  if (!p || !m) return res.status(400).json({ error: 'required' });
  const info = db.prepare('INSERT INTO signs (person,from_name,message) VALUES (?,?,?)').run(p,f,m);
  const row = db.prepare('SELECT id,person,from_name as fromName,from_name as "from",message,message as text,created_at,created_at as time FROM signs WHERE id=?').get(info.lastInsertRowid);
  res.json({ ok: true, entry: row });
});
app.get('/api/signs', (req, res) => {
  const person = (req.query.person||'').toString().trim();
  if (!person) return res.status(400).json({ error: 'person required' });
  const rows = db.prepare('SELECT id,person,from_name as "from",from_name as fromName,message,message as text,created_at,created_at as time FROM signs WHERE lower(person)=lower(?) ORDER BY id DESC LIMIT 100').all(person);
  res.json(rows);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[render] Listening 0.0.0.0:${PORT}`);
});
