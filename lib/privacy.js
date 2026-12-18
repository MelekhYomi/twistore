/* Private / public access control for twiStore downloads.
   - Public: collect info → download immediately (no code, no granted status)
   - Private: request → code via WhatsApp (developer forwards) → enter code → download
*/

const crypto = require('crypto');

/*--- Public requests (no code verification) ---*/
function generatePublicCode() {
  return crypto.randomBytes(4).toString('hex');
}

/* Save a public access request (just tracks that user submitted info) */
function savePublicRequest(store, appId, phone, name, email) {
  const requests = store.publicRequests || {};
  const normalizedPhone = phone.replace(/\s+/g, '').replace(/^\+/, '');
  requests[normalizedPhone] = {
    appId,
    phone,
    name: name || 'Anonymous',
    email: email || '',
    submittedAt: new Date().toISOString()
  };
  store.publicRequests = requests;
  return { normalizedPhone, success: true };
}

/* Check if a public request exists (for tracking) */
function hasPublicRequest(store, appId, phone) {
  const requests = store.publicRequests || {};
  const normalizedPhone = phone.replace(/\s+/g, '').replace(/^\+/, '');
  return Object.keys(requests).some(key => requests[key].appId === appId && key === normalizedPhone);
}

/*--- Private requests (WhatsApp-mediated code flow) ---*/
function generatePrivateCode(length = 20) {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

/* Save a private access request */
function savePrivateRequest(store, appId, phone, name, email) {
  const requests = store.privateRequests || {};
  const normalizedPhone = phone.replace(/\s+/g, '').replace(/^\+/, '');
  const code = generatePrivateCode();
  requests[normalizedPhone] = {
    appId,
    phone,
    name: name || 'Anonymous',
    email: email || '',
    status: 'pending',
    generatedCode: code,
    submittedAt: new Date().toISOString(),
    grantedAt: null
  };
  store.privateRequests = requests;
  return { normalizedPhone, code, success: true };
}

/* Grant private access: generate code based on user details, mark as granted */
function grantPrivateRequest(store, appId, phone) {
  const normalizedPhone = phone.replace(/\s+/g, '').replace(/^\+/, '');
  const requests = store.privateRequests || {};
  const request = requests[normalizedPhone];
  if (!request || request.status !== 'pending') return { success: false, error: 'No pending request' };
  
  /* Generate code based on user's details */
  const codeBase = `${appId}:${normalizedPhone}:${request.name || ''}:${request.email || ''}`;
  const code = crypto.createHash('sha256').update(codeBase).digest('base64').slice(0, 20);
  
  request.status = 'granted';
  request.generatedCode = code;
  request.grantedAt = new Date().toISOString();
  requests[normalizedPhone] = request;
  store.privateRequests = requests;
  return { success: true, code };
}

/* Check if private access is granted */
function checkPrivateRequest(store, appId, phone, code) {
  const normalizedPhone = phone.replace(/\s+/g, '').replace(/^\+/, '');
  const requests = store.privateRequests || {};
  const request = requests[normalizedPhone];
  
  if (!request) return { granted: false, reason: 'no_request' };
  if (request.appId !== appId) return { granted: false, reason: 'app_mismatch' };
  if (request.status !== 'granted') return { granted: false, reason: 'not_granted' };
  if (request.generatedCode !== code) return { granted: false, reason: 'code_mismatch' };
  
  return { granted: true, grantedAt: request.grantedAt };
}

/* Get pending private requests (for developer to review) */
function getPendingPrivateRequests(store) {
  const requests = store.privateRequests || {};
  return Object.values(requests).filter(r => r.status === 'pending');
}

/* Reset a private request */
function resetPrivateRequest(store, appId, phone) {
  const normalizedPhone = phone.replace(/\s+/g, '').replace(/^\+/, '');
  const requests = store.privateRequests || {};
  if (requests[normalizedPhone]) {
    requests[normalizedPhone].status = 'pending';
    requests[normalizedPhone].generatedCode = '';
    requests[normalizedPhone].grantedAt = null;
    store.privateRequests = requests;
  }
  return { success: true };
}

module.exports = {
  savePublicRequest,
  hasPublicRequest,
  savePrivateRequest,
  grantPrivateRequest,
  checkPrivateRequest,
  getPendingPrivateRequests,
  resetPrivateRequest
};
