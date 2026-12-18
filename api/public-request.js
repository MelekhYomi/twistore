/* POST /api/public-request { appId, name, whatsapp, email }
   Public apps collect contact details once before the download shows.
   No approval or code: the visitor can download as soon as this succeeds.
   Details are kept in the private store (STORE_REPO); nothing is sent anywhere else. */
const { read, write, configured, trim } = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });

  const b = req.body || {};
  const appId = trim(b.appId, 80);
  const name = trim(b.name, 40);
  const whatsapp = trim(b.whatsapp, 30);
  const email = trim(b.email, 100);

  if (!/^[a-z0-9-]+$/.test(appId)) return res.status(400).json({ error: 'Invalid app' });
  if (name.length < 2) return res.status(400).json({ error: 'Enter your name' });
  if (whatsapp.replace(/\D/g, '').length < 8) return res.status(400).json({ error: 'Enter your WhatsApp number with the country code' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });

  if (!configured()) return res.json({ ok: true, saved: false });

  try {
    const data = await read();
    data.publicRequests = data.publicRequests || {};
    const list = data.publicRequests[appId] || [];
    list.push({ name, whatsapp, email, date: new Date().toISOString() });
    data.publicRequests[appId] = list.slice(-200);
    await write(data);
    return res.json({ ok: true, saved: true });
  } catch (error) {
    return res.status(502).json({ error: 'Could not save your details. Try again.' });
  }
};
