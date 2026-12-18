/* GET /api/check-public?id=APP_ID&phone=PHONE
   Returns: { hasRequest, canDownload, message }
   Description: Checks if a user has submitted a public access request for the given app and phone.
   If they have, they can download immediately.
*/
const { hasPublicRequest } = require('../lib/privacy');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const id = String(req.query.id || '').slice(0, 80);
  const phone = String(req.query.phone || '').slice(0, 30);
  if (!/^[a-z0-9-]+$/.test(id) || !phone) return res.status(400).json({ error: 'Missing params' });

  try {
    const result = await hasPublicRequest({}, id, phone);
    if (result) {
      return res.json({ hasRequest: true, canDownload: true, message: 'You have submitted a request. You can now download the app.' });
    } else {
      return res.json({ hasRequest: false, canDownload: false, message: 'No request found. Submit a request first.' });
    }
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
};
