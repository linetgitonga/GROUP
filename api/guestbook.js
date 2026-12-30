// /api/guestbook — shared memory wall backed by Upstash Redis.
// GET returns newest-first entries; POST adds one. Shapes match local-server.js.
// Requires UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (Vercel Marketplace
// Redis integration). Without them this returns 500 and the frontend falls back
// to per-device localStorage.
const { Redis } = require('@upstash/redis');

const KEY = 'guestbook';
const ID_KEY = 'guestbook:id';
const MAX = 200;

module.exports = async function handler(req, res) {
    let redis;
    try {
        redis = Redis.fromEnv();
    } catch (err) {
        return res.status(500).json({ error: 'store unavailable', detail: err.message });
    }
    try {
        if (req.method === 'GET') {
            const raw = await redis.lrange(KEY, 0, MAX - 1);
            const entries = (raw || []).map((s) => {
                try {
                    return typeof s === 'string' ? JSON.parse(s) : s;
                } catch (e) {
                    return null;
                }
            }).filter(Boolean);
            return res.status(200).json(entries);
        }

        if (req.method === 'POST') {
            const { name, message } = req.body || {};
            if (!name || !message) {
                return res.status(400).json({ error: 'name and message required' });
            }
            const id = await redis.incr(ID_KEY);
            const entry = {
                id,
                name: String(name).slice(0, 100),
                message: String(message).slice(0, 500),
                created_at: new Date().toISOString(),
            };
            await redis.lpush(KEY, JSON.stringify(entry));
            await redis.ltrim(KEY, 0, MAX - 1);
            return res.status(200).json({ ok: true, id });
        }

        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: 'method not allowed' });
    } catch (err) {
        return res.status(500).json({ error: 'store unavailable', detail: err.message });
    }
};
