// GET /api/votes/[question] — tally for one question. Shape matches local-server.js:
// [{ pick, count }]
const { Redis } = require('@upstash/redis');

module.exports = async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'method not allowed' });
    }
    let redis;
    try {
        redis = Redis.fromEnv();
    } catch (err) {
        return res.status(500).json({ error: 'store unavailable', detail: err.message });
    }
    try {
        const q = req.query.question;
        if (!q) return res.status(400).json({ error: 'question required' });
        const counts = (await redis.hgetall('votes:' + q)) || {};
        const rows = Object.entries(counts).map(([pick, count]) => ({ pick, count: Number(count) }));
        rows.sort((a, b) => b.count - a.count);
        return res.status(200).json(rows);
    } catch (err) {
        return res.status(500).json({ error: 'store unavailable', detail: err.message });
    }
};
