/* GET /api/check-whatsapp-access?id=APP_ID&code=CODE
   Returns: { granted, codeMatches, phoneMatches, message }
   Description: Checks if a download code is valid for the given app and phone.
   Verifies: code matches stored generatedCode AND phone number matches stored phone.
*/
const { checkWhatsAppAccess } = require('../lib/privacy');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const id = String(req.query.id || '').slice(0, 80);
  const code = String(req.query.code || '').slice(0, 80);
  if (!/^[a-z0-9-]+$/.test(id) || !code) return res.status(400).json({ error: 'Missing params' });

  try {
    const result = await checkWhatsAppAccess({}, id, code);
    if (result.granted) {
      return res.json({ granted: true, codeMatches: true, phoneMatches: true, message: 'Access granted - you can download' });
    } else {
      /* Provide more specific feedback */
      let reason = result.reason || 'access_denied';
      if (reason === 'no_request') reason = 'No access request found for this app/phone';
      if (reason === 'app_mismatch') reason = 'App mismatch - this request is for a different app';
      if (reason === 'not_granted') reason = 'Access not yet granted by developer';
      if (reason === 'code_mismatch') reason = 'Code mismatch - the code does not match the generated code for your details';
      
      return res.json({ granted: false, codeMatches: false, phoneMatches: false, message: reason });
    }
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
};
