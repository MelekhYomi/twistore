/* POST /api/like { id } — one like per browser, tracked with a cookie. */
const { read, write, entry, configured, trim } = require('../lib/store');

const cookie = (req, name) => {
  const raw = req.headers.cookie || '';
  const found = raw.split(';').map((c) => c.trim()).find((c) => c.startsWith(name + '='));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : '';
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });
  if (!configured()) return res.status(503).json({ error: 'Likes are not configured' });

  const id = trim(req.body && req.body.id, 80);
  if (!/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ error: 'Invalid id' });
  const key = 'tw_like_' + id;

  try {
    const data = await read();
    const e = entry(data, id);
    if (!cookie(req, key)) {
      e.likes += 1;
      await write(data);
      res.setHeader('Set-Cookie', `${key}=1; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly`);
    }
    return res.json({ ok: true, likes: e.likes, liked: !!cookie(req, key) });
  } catch (error) {
    return res.status(502).json({ error: 'Could not save your like' });
  }
};
