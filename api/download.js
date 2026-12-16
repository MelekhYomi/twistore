/* GET /api/download?id=app&p=platform — counts the download and serves the file.
   The storage path is resolved here, never in the page, so it never reaches the browser. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { read, write, entry, configured, trim } = require('../lib/store');

const TYPES = {
  android: 'application/vnd.android.package-archive',
  windows: 'application/x-msdownload'
};

/* Encrypted files are stored as: 12-byte IV | 16-byte auth tag | ciphertext */
function decrypt(buf, keyB64) {
  if (!keyB64) throw new Error('Missing FILE_ENCRYPTION_KEY');
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) throw new Error('FILE_ENCRYPTION_KEY must be 32 bytes, base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}

async function count(id) {
  if (!configured()) return;
  try {
    const data = await read();
    entry(data, id).downloads += 1;
    await write(data);
  } catch (error) { /* counting must never block a download */ }
}

function send(res, buf, name, platform) {
  res.setHeader('Content-Type', TYPES[platform] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', buf.length);
  res.end(buf);
}

async function privateFile(res, id, platform, res0) {
  const manifest = JSON.parse(process.env.PRIVATE_FILES || '{}');
  const item = manifest[`${id}:${platform}`];
  if (!item || !process.env.FILES_REPO || !process.env.FILES_TOKEN) return false;
  const url = `https://api.github.com/repos/${process.env.FILES_REPO}/contents/${encodeURIComponent(item.path)}`;
  const r = await fetch(url, {
    headers: {
      Authorization: `Bearer ${process.env.FILES_TOKEN}`,
      Accept: 'application/vnd.github.raw+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'twistore'
    }
  });
  if (!r.ok) return false;
  let buf = Buffer.from(await r.arrayBuffer());
  if (item.encrypted) buf = decrypt(buf, process.env.FILE_ENCRYPTION_KEY);
  send(res, buf, path.basename(item.path), platform);
  return true;
}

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

  await count(id);

  try {
    if (await privateFile(res, id, platform)) return;
  } catch (error) {
    return res.status(502).end('Could not read the private file');
  }

  const local = app.downloads && app.downloads[platform];
  if (local && local.url && !/^https?:\/\//i.test(local.url)) {
    const file = path.join(__dirname, '..', local.url);
    if (fs.existsSync(file)) {
      let buf = fs.readFileSync(file);
      if (local.encrypted) {
        try { buf = decrypt(buf, process.env.FILE_ENCRYPTION_KEY); }
        catch (error) { return res.status(500).end('Could not decrypt the file'); }
      }
      return send(res, buf, path.basename(file), platform);
    }
    return res.status(503).end('This download is not available yet');
  }

  const rel = await latest(app.repo);
  const assets = (rel && rel.assets) || [];
  const asset = platform === 'android'
    ? assets.find((a) => /\.apk$/i.test(a.name))
    : assets.find((a) => /setup/i.test(a.name) && /\.exe$/i.test(a.name));
  return res.redirect(302, (asset && asset.browser_download_url) ||
    `https://github.com/${app.repo}/releases/latest`);
};

