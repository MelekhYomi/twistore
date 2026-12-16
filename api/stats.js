/* GET /api/stats?id=app-id — public read of counts and recent feedback. */
const { read, entry, configured } = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const id = String(req.query.id || '').slice(0, 80);
  if (!id) return res.status(400).json({ error: 'Missing id' });
  if (!configured()) return res.json({ unavailable: true, downloads: 0, likes: 0, feedback: [] });

  try {
    const data = await read();
    const e = entry(data, id);
    return res.json({
      downloads: e.downloads,
      likes: e.likes,
      feedback: e.feedback.slice(-20).reverse().map((f) => ({
        name: f.name || 'Anonymous',
        rating: Number(f.rating) || 0,
        text: f.text || '',
        date: f.date || ''
      }))
    });
  } catch (error) {
    return res.json({ unavailable: true, downloads: 0, likes: 0, feedback: [] });
  }
};
