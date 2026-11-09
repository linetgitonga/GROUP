// GET /api/votes — all vote tallies across questions. Shape matches local-server.js:
// [{ question, pick, count }]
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
        const questions = (await redis.smembers('vote:questions')) || [];
        const rows = [];
        for (const q of questions) {
            const counts = (await redis.hgetall('votes:' + q)) || {};
            for (const [pick, count] of Object.entries(counts)) {
                rows.push({ question: q, pick, count: Number(count) });
            }
        }
        rows.sort((a, b) => a.question.localeCompare(b.question) || b.count - a.count);
        return res.status(200).json(rows);
    } catch (err) {
        return res.status(500).json({ error: 'store unavailable', detail: err.message });
    }
};
