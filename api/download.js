/* GET /api/download?id=app&p=platform
   Public downloads only: counts the download, serves a local file when one is
   listed in apps.json, otherwise redirects to the app's latest GitHub release.
   Private apps are handled by the Cloudflare Worker (see PRIVATE-ACCESS.md). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { read, write, entry, configured, trim } = require('../lib/store');

const TYPES = {
  android: 'application/vnd.android.package-archive',
  windows: 'application/x-msdownload'
};

let releaseCache = { repo: '', at: 0, data: null };
async function latest(repo) {
  if (releaseCache.repo === repo && Date.now() - releaseCache.at < 600000) return releaseCache.data;
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'twistore' }
  });
  if (!r.ok) return null;
  const data = await r.json();
  releaseCache = { repo, at: Date.now(), data };
  return data;
}

/* Encrypted files are stored as: 12-byte IV | 16-byte auth tag | ciphertext */
function decrypt(buf, keyB64) {
  if (!keyB64) throw new Error('Missing FILE_ENCRYPTION_KEY');
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) throw new Error('FILE_ENCRYPTION_KEY must be 32 bytes, base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
}

async function count(id) {
  if (!configured()) return;
  try {
    const data = await read();
    entry(data, id).downloads += 1;
    await write(data);
  } catch (error) { /* counting must never block a download */ }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).end();

  const id = trim(req.query.id, 80);
  const platform = trim(req.query.p, 10);
  if (!/^[a-z0-9-]+$/.test(id) || !['android', 'windows'].includes(platform)) {
    return res.status(400).end('Invalid download');
  }

  let apps;
  try {
    apps = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps.json'), 'utf8')).apps;
  } catch (error) {
    return res.status(500).end('App list unavailable');
  }
  const app = apps.find((a) => a.id === id);
  if (!app || !app.platforms.includes(platform)) return res.status(404).end('App not found');
  if (app.access === 'private') return res.status(403).end('This app needs a personal link. Request access from its page.');

  await count(id);

  const local = app.downloads && app.downloads[platform];
  if (local && local.url && !/^https?:\/\//i.test(local.url)) {
    const file = path.join(__dirname, '..', local.url);
    if (!fs.existsSync(file)) return res.status(503).end('This download is not available yet');
    let buf = fs.readFileSync(file);
    if (local.encrypted) {
      try { buf = decrypt(buf, process.env.FILE_ENCRYPTION_KEY); }
      catch (error) { return res.status(500).end('Could not decrypt the file'); }
    }
    res.setHeader('Content-Type', TYPES[platform] || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(file)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', buf.length);
    return res.end(buf);
  }

  const rel = await latest(app.repo);
  const assets = (rel && rel.assets) || [];
  const asset = platform === 'android'
    ? assets.find((a) => /\.apk$/i.test(a.name))
    : assets.find((a) => /setup/i.test(a.name) && /\.exe$/i.test(a.name));
  return res.redirect(302, (asset && asset.browser_download_url) ||
    `https://github.com/${app.repo}/releases/latest`);
};
