/* POST /api/feedback { id, name, rating, text, website } — adds feedback to the store. */
const { read, write, entry, configured, trim } = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });
  if (!configured()) return res.status(503).json({ error: 'Feedback is not configured' });

  const b = req.body || {};
  const id = trim(b.id, 80);
  const text = trim(b.text, 500);
  const name = trim(b.name, 40) || 'Anonymous';
  const rating = Math.min(5, Math.max(1, Number(b.rating) || 5));
  if (!/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ error: 'Invalid app' });
  if (text.length < 3) return res.status(400).json({ error: 'Please write a little more' });
  if (trim(b.website, 100)) return res.json({ ok: true, ignored: true }); // honeypot

  const item = {
    name,
    rating,
    text,
    date: new Date().toISOString().slice(0, 10)
  };

  try {
    const data = await read();
    const e = entry(data, id);
    e.feedback.push(item);
    if (e.feedback.length > 100) e.feedback = e.feedback.slice(-100);
    await write(data);
    return res.json({ ok: true, entry: item });
  } catch (error) {
    return res.status(502).json({ error: 'Could not save your feedback' });
  }
};
