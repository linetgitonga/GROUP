// /api/signs — yearbook signing wall per person. Backed by Upstash Redis.
// GET ?person=Name returns entries for that person (newest first)
// POST { person, message, from } saves a sign. Falls back shape matches local-server.
// Requires UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
const { Redis } = require('@upstash/redis');

const MAX_PER_PERSON = 100;

function keyForPerson(person) {
  return 'signs:' + String(person).toLowerCase().trim().slice(0, 120);
}

module.exports = async function handler(req, res) {
  let redis;
  try {
    redis = Redis.fromEnv();
  } catch (err) {
    return res.status(500).json({ error: 'store unavailable', detail: err.message });
  }
  try {
    if (req.method === 'GET') {
      const person = (req.query.person || '').toString().trim();
      if (!person) return res.status(400).json({ error: 'person query required' });
      const raw = await redis.lrange(keyForPerson(person), 0, MAX_PER_PERSON - 1);
      const entries = (raw || []).map(s => {
        try { return typeof s === 'string' ? JSON.parse(s) : s; } catch { return null; }
      }).filter(Boolean);
      return res.status(200).json(entries);
    }
    if (req.method === 'POST') {
      const { person, message, from } = req.body || {};
      if (!person || !message) return res.status(400).json({ error: 'person and message required' });
      const entry = {
        id: Date.now(),
        person: String(person).slice(0, 120),
        from: String(from || 'Anonymous').slice(0, 100),
        message: String(message).slice(0, 500),
        // use text for backward compat with old frontend that expects text/time
        text: String(message).slice(0, 500),
        created_at: new Date().toISOString(),
        time: new Date().toISOString(),
      };
      await redis.lpush(keyForPerson(person), JSON.stringify(entry));
      await redis.ltrim(keyForPerson(person), 0, MAX_PER_PERSON - 1);
      return res.status(200).json({ ok: true, entry });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: 'store unavailable', detail: err.message });
  }
};
