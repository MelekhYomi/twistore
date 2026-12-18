/* POST /api/grant-whatsapp
   Body: { appId, phone }
   Description: Developer grants access to a pending WhatsApp request.
   Generates a unique code based on the user's details (phone/name/email).
   The code becomes valid for that phone + app combination.
*/
const { grantWhatsAppAccess } = require('../lib/privacy');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });

  const b = req.body || {};
  const appId = String(b.appId || '').trim().slice(0, 80);
  const phone = String(b.phone || '').trim().slice(0, 30);

  if (!/^[a-z0-9-]+$/.test(appId) || !phone) return res.status(400).json({ error: 'Invalid params' });

  try {
    const result = await grantWhatsAppAccess({}, appId, phone);
    if (result.success) {
      return res.json({ success: true, code: result.code, message: 'Access granted - code generated based on user details' });
    } else {
      return res.status(404).json({ error: 'No pending request for this phone/app' });
    }
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
};
