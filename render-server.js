const express = require('express');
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

// DB setup with fallback to JSON file if better-sqlite3 fails on Render
let useSqlite = false;
let db = null;
let storagePath = null;
const diskPath = process.env.RENDER_DISK_PATH;
if (diskPath) {
  try { fs.mkdirSync(diskPath, { recursive: true }); } catch (e) {}
  storagePath = diskPath;
} else {
  storagePath = path.join(__dirname, 'data');
  try { fs.mkdirSync(storagePath, { recursive: true }); } catch (e) {}
}
const dbPath = path.join(storagePath, 'yearbook.db');
const jsonPath = path.join(storagePath, 'yearbook.json');

console.log('[render] storagePath:', storagePath, 'dbPath:', dbPath);

try {
  const Database = require('better-sqlite3');
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS votes (id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL, pick TEXT NOT NULL, voter TEXT DEFAULT 'anon', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS guestbook (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS signs (id INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL, from_name TEXT DEFAULT 'Anonymous', message TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_signs_person ON signs(person);
    CREATE INDEX IF NOT EXISTS idx_votes_question ON votes(question);
  `);
  useSqlite = true;
  console.log('[render] SQLite ready');
} catch (e) {
  console.warn('[render] better-sqlite3 not available, falling back to JSON file store at', jsonPath, e.message);
  useSqlite = false;
  if (!fs.existsSync(jsonPath)) {
    fs.writeFileSync(jsonPath, JSON.stringify({ votes: [], guestbook: [], signs: [] }), 'utf8');
  }
}

function jsonStore() {
  try {
    const raw = fs.readFileSync(jsonPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { votes: [], guestbook: [], signs: [] };
  }
}
function saveJsonStore(data) {
  fs.writeFileSync(jsonPath, JSON.stringify(data), 'utf8');
}

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'CS2026 yearbook API',
    mode: useSqlite ? 'sqlite' : 'json-fallback',
    storagePath,
    endpoints: ['GET /api/guestbook','POST /api/guestbook','POST /api/vote','GET /api/votes','GET /api/votes/:question','GET /api/signs?person=...','POST /api/signs','GET /health']
  });
});
app.get('/health', (req, res) => res.json({ ok: true, mode: useSqlite ? 'sqlite' : 'json', time: new Date().toISOString(), storagePath, dbExists: fs.existsSync(dbPath), jsonExists: fs.existsSync(jsonPath) }));

// votes
app.post('/api/vote', (req, res) => {
  const { question, pick, voter } = req.body || {};
  if (!question || !pick) return res.status(400).json({ error: 'question and pick required' });
  const q = String(question).slice(0,200);
  const p = String(pick).slice(0,120);
  const v = String(voter||'anon').slice(0,100);
  if (useSqlite) {
    db.prepare('INSERT INTO votes (question,pick,voter) VALUES (?,?,?)').run(q,p,v);
    return res.json({ ok: true });
  }
  const s = jsonStore();
  s.votes.push({ id: Date.now(), question: q, pick: p, voter: v, created_at: new Date().toISOString() });
  saveJsonStore(s);
  res.json({ ok: true });
});
app.get('/api/votes', (req, res) => {
  if (useSqlite) {
    const rows = db.prepare('SELECT question, pick, COUNT(*) as count FROM votes GROUP BY question, pick ORDER BY question, count DESC').all();
    return res.json(rows);
  }
  const s = jsonStore();
  const map = {};
  s.votes.forEach(r => { const k = r.question+'||'+r.pick; if(!map[k]) map[k]={question:r.question,pick:r.pick,count:0}; map[k].count++; });
  const rows = Object.values(map).sort((a,b)=>a.question.localeCompare(b.question)||b.count-a.count);
  res.json(rows);
});
app.get('/api/votes/:question', (req, res) => {
  if (useSqlite) {
    const rows = db.prepare('SELECT pick, COUNT(*) as count FROM votes WHERE question=? GROUP BY pick ORDER BY count DESC').all(req.params.question);
    return res.json(rows);
  }
  const s = jsonStore();
  const q = req.params.question;
  const map = {};
  s.votes.filter(r=>r.question===q).forEach(r=>{ if(!map[r.pick]) map[r.pick]={pick:r.pick,count:0}; map[r.pick].count++; });
  res.json(Object.values(map).sort((a,b)=>b.count-a.count));
});

// guestbook
app.post('/api/guestbook', (req, res) => {
  const { name, message } = req.body || {};
  if (!name || !message) return res.status(400).json({ error: 'name and message required' });
  const n = String(name).trim().slice(0,100);
  const m = String(message).trim().slice(0,500);
  if (!n || !m) return res.status(400).json({ error: 'required' });
  if (useSqlite) {
    const info = db.prepare('INSERT INTO guestbook (name,message) VALUES (?,?)').run(n,m);
    return res.json({ ok: true, id: info.lastInsertRowid });
  }
  const s = jsonStore();
  const entry = { id: Date.now(), name: n, message: m, created_at: new Date().toISOString() };
  s.guestbook.unshift(entry);
  s.guestbook = s.guestbook.slice(0,200);
  saveJsonStore(s);
  res.json({ ok: true, id: entry.id });
});
app.get('/api/guestbook', (req, res) => {
  if (useSqlite) {
    const rows = db.prepare('SELECT id,name,message,created_at FROM guestbook ORDER BY id DESC LIMIT 200').all();
    return res.json(rows);
  }
  const s = jsonStore();
  res.json(s.guestbook.slice(0,200));
});

// signs per person
app.post('/api/signs', (req, res) => {
  const { person, message, from } = req.body || {};
  if (!person || !message) return res.status(400).json({ error: 'person and message required' });
  const p = String(person).trim().slice(0,120);
  const m = String(message).trim().slice(0,500);
  const f = String(from||'Anonymous').trim().slice(0,100) || 'Anonymous';
  if (!p || !m) return res.status(400).json({ error: 'required' });
  if (useSqlite) {
    const info = db.prepare('INSERT INTO signs (person,from_name,message) VALUES (?,?,?)').run(p,f,m);
    const row = db.prepare('SELECT id,person,from_name as fromName,from_name as "from",message,message as text,created_at,created_at as time FROM signs WHERE id=?').get(info.lastInsertRowid);
    return res.json({ ok: true, entry: row });
  }
  const s = jsonStore();
  const row = { id: Date.now(), person: p, fromName: f, from: f, message: m, text: m, created_at: new Date().toISOString(), time: new Date().toISOString() };
  s.signs.unshift(row);
  s.signs = s.signs.slice(0,500);
  saveJsonStore(s);
  res.json({ ok: true, entry: row });
});
app.get('/api/signs', (req, res) => {
  const person = (req.query.person||'').toString().trim();
  if (!person) return res.status(400).json({ error: 'person required' });
  if (useSqlite) {
    const rows = db.prepare('SELECT id,person,from_name as "from",from_name as fromName,message,message as text,created_at,created_at as time FROM signs WHERE lower(person)=lower(?) ORDER BY id DESC LIMIT 100').all(person);
    return res.json(rows);
  }
  const s = jsonStore();
  const rows = s.signs.filter(r=>r.person.toLowerCase()===person.toLowerCase()).slice(0,100);
  res.json(rows);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[render] Listening 0.0.0.0:${PORT} mode=${useSqlite?'sqlite':'json'}`);
});
