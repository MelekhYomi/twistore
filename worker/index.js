/* twiStore private-access API (Cloudflare Worker + KV). */
const enc = new TextEncoder();
const MAX_ATTEMPTS = 5;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars, no 0/O/1/I

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function hmac(secret, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const c = [...bytes].map((b) => ALPHABET[b % 32]).join('');
  return c.slice(0, 4) + '-' + c.slice(4);
}
const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const digits = (s) => String(s || '').replace(/\D/g, '');
const last10 = (s) => digits(s).slice(-10);

function normPhone(raw, env) {
  let d = digits(raw);
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0') && env.DEFAULT_COUNTRY_CODE) d = digits(env.DEFAULT_COUNTRY_CODE) + d.slice(1);
  return d.length >= 8 && d.length <= 15 ? d : null;
}
const apps = (env) => { try { return JSON.parse(env.PRIVATE_APPS || '{}'); } catch { return {}; } };

/* ---------- HTTP helpers ---------- */
function corsHeaders(env, req) {
  const origin = req.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim());
  const h = { 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin' };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const reply = (env, req, data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(env, req) } });
const fail = (env, req, status, error) => reply(env, req, { error }, status);

async function hit(env, key, limit, ttl) {
  const n = parseInt((await env.DB.get(key)) || '0', 10);
  if (n >= limit) return false;
  await env.DB.put(key, String(n + 1), { expirationTtl: Math.max(60, ttl) });
  return true;
}
const ip = (req) => req.headers.get('CF-Connecting-IP') || 'unknown';

/* ---------- Admin session ---------- */
async function adminOk(env, req) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const [exp, sig] = t.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEq(sig, await hmac(env.SESSION_SECRET, 'admin.' + exp));
}

/* ---------- GitHub (private repo) ---------- */
const ghHeaders = (env, accept) => ({
  Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: accept,
  'User-Agent': 'twistore-worker', 'X-GitHub-Api-Version': '2022-11-28'
});
async function latestRelease(env, repo) {
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: ghHeaders(env, 'application/vnd.github+json') });
  if (!r.ok) return null;
  const d = await r.json();
  const a = d.assets || [];
  return {
    version: d.tag_name,
    android: a.find((x) => /\.apk$/i.test(x.name)),
    windows: a.find((x) => /setup/i.test(x.name) && /\.exe$/i.test(x.name))
  };
}

/* ---------- Grants ---------- */
const getGrant = (env, id) => (id && /^[\w-]{10,64}$/.test(id) ? env.DB.get('grant:' + id, 'json') : null);
const putGrant = (env, g) => env.DB.put('grant:' + g.tokenId, JSON.stringify(g), { expirationTtl: Math.ceil((g.expiresAt - Date.now()) / 1000) + 30 * 86400 });
function grantState(g) {
  if (!g) return 'invalid';
  if (g.revoked) return 'revoked';
  if (Date.now() > g.expiresAt) return 'expired';
  if (g.locked) return 'locked';
  return 'ok';
}
const STATE_MSG = {
  invalid: 'This link is not valid. Ask for a new one.',
  revoked: 'This access was cancelled. Contact the person who sent it.',
  expired: 'This link has expired. Ask for a new one.',
  locked: 'Too many wrong attempts. Ask for a new link.'
};

/* ---------- Routes ---------- */
async function createRequest(env, req) {
  if (!(await hit(env, 'rl:req:' + ip(req), 10, 3600))) return fail(env, req, 429, 'Too many requests. Try again later.');
  const b = await req.json().catch(() => ({}));
  if (b.website) return reply(env, req, { ok: true }); // honeypot
  const app = apps(env)[b.appId];
  const name = String(b.name || '').trim().slice(0, 80);
  const email = String(b.email || '').trim().slice(0, 120);
  const phone = normPhone(b.phone, env);
  const platform = ['android', 'windows'].includes(b.platform) ? b.platform : '';
  if (!app) return fail(env, req, 400, 'Unknown app.');
  if (name.length < 2) return fail(env, req, 400, 'Enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(env, req, 400, 'Enter a valid email address.');
  if (!phone) return fail(env, req, 400, 'Enter your WhatsApp number with the country code, for example +234 801 234 5678.');

  const dupKey = `dup:${b.appId}:${last10(phone)}`;
  const dup = await env.DB.get(dupKey);
  let rec = dup ? await env.DB.get('req:' + dup, 'json') : null;
  if (!rec) {
    rec = { id: Date.now().toString(36) + '-' + rand(4), appId: b.appId, appName: app.name, name, phone, email, platform, status: 'pending', createdAt: Date.now(), grantId: null };
    await env.DB.put('req:' + rec.id, JSON.stringify(rec));
    await env.DB.put(dupKey, rec.id, { expirationTtl: 86400 });
  }
  const msg = `Hello, I would like access to ${app.name}.\n\nRequest ID: ${rec.id}\nName: ${rec.name}\nWhatsApp: +${rec.phone}\nEmail: ${rec.email}` + (rec.platform ? `\nDevice: ${rec.platform === 'android' ? 'Android' : 'Windows'}` : '');
  return reply(env, req, { ok: true, id: rec.id, whatsapp: digits(env.ADMIN_WHATSAPP), message: msg });
}

async function accessInfo(env, req, url) {
  const g = await getGrant(env, url.searchParams.get('t'));
  const s = grantState(g);
  if (s === 'invalid' || s === 'revoked' || s === 'expired') return fail(env, req, s === 'invalid' ? 404 : 410, STATE_MSG[s]);
  return reply(env, req, { ok: true, appName: apps(env)[g.appId]?.name || 'App', locked: s === 'locked', message: s === 'locked' ? STATE_MSG.locked : undefined });
}

async function verifyAccess(env, req) {
  const b = await req.json().catch(() => ({}));
  const g = await getGrant(env, b.t);
  const s = grantState(g);
  if (s !== 'ok') return fail(env, req, s === 'invalid' ? 404 : s === 'locked' ? 423 : 410, STATE_MSG[s]);
  if (!(await hit(env, 'rl:ver:' + ip(req), 30, 900))) return fail(env, req, 429, 'Too many attempts. Wait a few minutes.');

  const codeOk = safeEq(await sha256(g.salt + normCode(b.code)), g.codeHash);
  const phoneOk = last10(b.phone).length === 10 && last10(b.phone) === g.phoneKey;
  if (!(codeOk && phoneOk)) {
    g.attempts = (g.attempts || 0) + 1;
    if (g.attempts >= MAX_ATTEMPTS) g.locked = true;
    await putGrant(env, g);
    return fail(env, req, g.locked ? 423 : 401, g.locked ? STATE_MSG.locked : `The code or WhatsApp number is not right. ${MAX_ATTEMPTS - g.attempts} tries left.`);
  }
  if (g.downloads >= g.maxDownloads) return fail(env, req, 410, 'The download limit for this link has been reached. Ask for a new link.');
  if (g.attempts) { g.attempts = 0; await putGrant(env, g); }

  const app = apps(env)[g.appId];
  const rel = app && (await latestRelease(env, app.repo));
  if (!rel) return fail(env, req, 502, 'Could not reach the release files. Try again in a minute.');
  const origin = new URL(req.url).origin;
  const exp = Date.now() + 10 * 60 * 1000;
  const list = [];
  for (const p of ['android', 'windows']) {
    const a = rel[p];
    if (!a) continue;
    const sig = await hmac(env.SESSION_SECRET, `${g.tokenId}.${p}.${exp}`);
    list.push({ platform: p, size: a.size, url: `${origin}/dl?g=${g.tokenId}&p=${p}&e=${exp}&s=${sig}` });
  }
  return reply(env, req, { ok: true, name: g.name, appName: app.name, version: rel.version, files: list, remaining: g.maxDownloads - g.downloads, expiresAt: g.expiresAt });
}

async function download(env, req, url) {
  const q = url.searchParams, id = q.get('g'), p = q.get('p'), exp = q.get('e'), sig = q.get('s') || '';
  const page = (msg, st) => new Response(msg, { status: st, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  if (!id || !['android', 'windows'].includes(p) || Number(exp) < Date.now()) return page('This download link has expired. Go back and unlock it again.', 410);
  if (!safeEq(sig, await hmac(env.SESSION_SECRET, `${id}.${p}.${exp}`))) return page('Invalid download link.', 403);
  const g = await getGrant(env, id);
  if (grantState(g) !== 'ok') return page(STATE_MSG[grantState(g)], 403);
  if (g.downloads >= g.maxDownloads) return page('Download limit reached. Ask for a new link.', 403);
  const app = apps(env)[g.appId];
  const rel = app && (await latestRelease(env, app.repo));
  const asset = rel && rel[p];
  if (!asset) return page('That file is not available.', 404);
  const r = await fetch(`https://api.github.com/repos/${app.repo}/releases/assets/${asset.id}`, { headers: ghHeaders(env, 'application/octet-stream'), redirect: 'manual' });
  const loc = r.headers.get('Location');
  if (!(r.status >= 300 && r.status < 400 && loc)) return page('Could not fetch the file. Try again.', 502);
  g.downloads += 1;
  await putGrant(env, g);
  return new Response(null, { status: 302, headers: { Location: loc, 'Cache-Control': 'no-store' } });
}

/* ---------- Admin ---------- */
async function adminLogin(env, req) {
  if (!(await hit(env, 'rl:adm:' + ip(req), 8, 900))) return fail(env, req, 429, 'Too many attempts. Wait 15 minutes.');
  const b = await req.json().catch(() => ({}));
  const ok = safeEq(await sha256(String(b.password || '')), await sha256(env.ADMIN_PASSWORD));
  if (!ok) return fail(env, req, 401, 'Wrong password.');
  const exp = Date.now() + 12 * 3600 * 1000;
  return reply(env, req, { token: `${exp}.${await hmac(env.SESSION_SECRET, 'admin.' + exp)}` });
}

async function adminList(env, req) {
  const { keys } = await env.DB.list({ prefix: 'req:', limit: 1000 });
  const recent = keys.slice(-150).reverse();
  const out = [];
  for (const k of recent) {
    const r = await env.DB.get(k.name, 'json');
    if (!r) continue;
    const g = r.grantId ? await getGrant(env, r.grantId) : null;
    out.push({ ...r, grant: g ? { state: grantState(g), downloads: g.downloads, maxDownloads: g.maxDownloads, expiresAt: g.expiresAt, attempts: g.attempts } : null });
  }
  return reply(env, req, { requests: out });
}

async function adminApprove(env, req) {
  const b = await req.json().catch(() => ({}));
  const r = await env.DB.get('req:' + b.id, 'json');
  if (!r) return fail(env, req, 404, 'Request not found.');
  if (r.grantId) { const old = await getGrant(env, r.grantId); if (old) { old.revoked = true; await putGrant(env, old); } }
  const days = Math.min(Math.max(parseInt(b.days, 10) || 7, 1), 90);
  const maxDownloads = Math.min(Math.max(parseInt(b.maxDownloads, 10) || 3, 1), 20);
  const code = makeCode(), salt = rand(8), tokenId = rand(18);
  const g = { tokenId, reqId: r.id, appId: r.appId, name: r.name, phone: r.phone, phoneKey: last10(r.phone), salt, codeHash: await sha256(salt + normCode(code)),
    createdAt: Date.now(), expiresAt: Date.now() + days * 86400000, maxDownloads, downloads: 0, attempts: 0, locked: false, revoked: false };
  await putGrant(env, g);
  r.status = 'approved'; r.grantId = tokenId;
  await env.DB.put('req:' + r.id, JSON.stringify(r));
  const link = `${env.SITE_URL}/get.html?t=${tokenId}`;
  const appName = apps(env)[r.appId]?.name || 'the app';
  const message = `Hello ${r.name.split(' ')[0]}, your access to ${appName} is ready.\n\nOpen this link on this WhatsApp number:\n${link}\n\nAccess code: ${code}\n\nYou will be asked for the code and your WhatsApp number. The link works for ${days} days and ${maxDownloads} downloads. Please do not share it.`;
  return reply(env, req, { link, code, days, maxDownloads, message, waLink: `https://wa.me/${r.phone}?text=${encodeURIComponent(message)}` });
}

async function adminSetStatus(env, req, status) {
  const b = await req.json().catch(() => ({}));
  const r = await env.DB.get('req:' + b.id, 'json');
  if (!r) return fail(env, req, 404, 'Request not found.');
  if (r.grantId) { const g = await getGrant(env, r.grantId); if (g) { g.revoked = true; await putGrant(env, g); } }
  r.status = status;
  await env.DB.put('req:' + r.id, JSON.stringify(r));
  return reply(env, req, { ok: true });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env, req) });
    try {
      if (path === '/dl' && req.method === 'GET') return await download(env, req, url);
      if (path === '/api/request' && req.method === 'POST') return await createRequest(env, req);
      if (path === '/api/access/info' && req.method === 'GET') return await accessInfo(env, req, url);
      if (path === '/api/access/verify' && req.method === 'POST') return await verifyAccess(env, req);
      if (path === '/api/admin/login' && req.method === 'POST') return await adminLogin(env, req);
      if (path.startsWith('/api/admin/')) {
        if (!(await adminOk(env, req))) return fail(env, req, 401, 'Please sign in again.');
        if (path === '/api/admin/requests' && req.method === 'GET') return await adminList(env, req);
        if (path === '/api/admin/approve' && req.method === 'POST') return await adminApprove(env, req);
        if (path === '/api/admin/revoke' && req.method === 'POST') return await adminSetStatus(env, req, 'revoked');
        if (path === '/api/admin/deny' && req.method === 'POST') return await adminSetStatus(env, req, 'denied');
      }
      return fail(env, req, 404, 'Not found.');
    } catch (e) {
      return fail(env, req, 500, 'Something went wrong. Try again.');
    }
  }
};
