// POST /api/vote — record a Fun Zone vote in Upstash Redis. Shape matches local-server.js.
const { Redis } = require('@upstash/redis');

module.exports = async function handler(req, res) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'method not allowed' });
    }
    let redis;
    try {
        redis = Redis.fromEnv();
    } catch (err) {
        return res.status(500).json({ error: 'store unavailable', detail: err.message });
    }
    try {
        const { question, pick } = req.body || {};
        if (!question || !pick) {
            return res.status(400).json({ error: 'question and pick required' });
        }
        const q = String(question).slice(0, 200);
        const p = String(pick).slice(0, 120);
        await redis.sadd('vote:questions', q);
        await redis.hincrby('votes:' + q, p, 1);
        return res.status(200).json({ ok: true });
    } catch (err) {
        return res.status(500).json({ error: 'store unavailable', detail: err.message });
    }
};
