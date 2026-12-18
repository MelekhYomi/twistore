/* POST /api/request-public
   Body: { appId, name, whatsapp, email }
   Description: User submits access request for a public app.
   The request is stored. The user can download immediately after submitting.
*/
const { savePublicRequest } = require('../lib/privacy');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });

  const b = req.body || {};
  const appId = String(b.appId || '').trim().slice(0, 80);
  const name = String(b.name || '').trim().slice(0, 40) || 'Anonymous';
  const whatsapp = String(b.whatsapp || '').trim().slice(0, 30);
  const email = String(b.email || '').trim().slice(0, 100) || '';

  if (!/^[a-z0-9-]+$/.test(appId)) return res.status(400).json({ error: 'Invalid app' });
  if (whatsapp.length < 5) return res.status(400).json({ error: 'WhatsApp number too short' });
  if (whatsapp && !/^[0-9+\s]+$/.test(whatsapp.replace(/\s+/g, ''))) return res.status(400).json({ error: 'WhatsApp number format' });

  try {
    const result = await savePublicRequest({}, appId, whatsapp, name, email);
    if (result.success) {
      return res.json({
        success: true,
        normalizedPhone: result.normalizedPhone,
        status: 'public_submitted',
        message: 'Access request submitted. You can now download the app.',
        canDownload: true
      });
    } else {
      return res.status(500).json({ error: 'Could not save request' });
    }
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
};
