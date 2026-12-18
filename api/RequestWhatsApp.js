/* POST /api/request-whatsapp
   Body: { appId, name, whatsapp, email }
   Description: User submits access request for a private app.
   The request is stored with status "pending_whatsapp".
   The developer will receive it and send a code to their WhatsApp.
*/
const { saveWhatsAppRequest } = require('../lib/privacy');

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
    const result = await saveWhatsAppRequest({}, appId, whatsapp, name, email);
    if (result.success) {
      return res.json({
        success: true,
        normalizedPhone: result.normalizedPhone,
        status: 'pending_whatsapp',
        message: 'Access request submitted. Developer will send code to their WhatsApp. You can check the store for pending requests.'
      });
    } else {
      return res.status(500).json({ error: 'Could not save request' });
    }
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
};
