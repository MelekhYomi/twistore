/* GET /api/download?id=app&p=platform — counts download and serves the file.
   Also handles private app access via /api/private-download?id=app&p=platform&code=CODE&phone=PHONE */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { read, write, entry, configured, trim } = require('../lib/store');

const TYPES = {
  android: 'application/vnd.android.package-archive',
  windows: 'application/x-msdownload'
};

/* Serve download for both public and private apps */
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

  /* Check if this is a private app download request with code */
  const isPrivate = app.privacy === 'private';

  if (isPrivate && req.query.code && req.query.phone) {
    /* Private download: verify access code */
    const code = req.query.code;
    const phone = req.query.phone;

    /* Generate expected code: sha256(phone + appId + secret) */
    const secret = process.env.PRIVATE_DOWNLOAD_SECRET || 'twiStore-private';
    const expectedCode = crypto
      .createHash('sha256')
      .update(phone + id + secret)
      .digest('base64')
      .slice(0, 80);

    if (code !== expectedCode) {
      return res.status(403).end('Access denied - invalid access code');
    }

    /* Code matches - serve the download file */
    /* Try local file first */
    const local = app.downloads && app.downloads[platform];
    if (local && local.url && !/^https?:\/\//i.test(local.url)) {
      const file = path.join(__dirname, '..', local.url);
      if (fs.existsSync(file)) {
        let buf = fs.readFileSync(file);
        /* If encrypted, decrypt */
        if (local.encrypted && process.env.FILE_ENCRYPTION_KEY) {
          try {
            const key = Buffer.from(process.env.FILE_ENCRYPTION_KEY, 'base64');
            const iv = buf.subarray(0, 12);
            const tag = buf.subarray(12, 28);
            const data = buf.subarray(28);
            const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
            decipher.setAuthTag(tag);
            buf = Buffer.concat([decipher.update(data), decipher.final()]);
          } catch (e) { return res.status(500).end('Could not decrypt the file'); }
        }
        return send(res, buf, path.basename(file), platform);
      }
    }

    /* If not local, redirect to GitHub release */
    return res.redirect(302, `https://github.com/${app.repo}/releases/latest`);
  } else {
    /* Public app: count the download */
    try {
      entry(app.id).downloads += 1;
      await write(apps);
    } catch (error) { /* counting must never block a download */ }

    /* Serve the download for public apps via GitHub release */
    const rel = await fetch(`https://api.github.com/repos/${app.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'twistore' }
    });
    if (rel && rel.ok) {
      const data = await rel.json();
      const assets = data.assets || [];
      const asset = platform === 'android'
        ? data.assets.find((a) => /\.apk$/i.test(a.name))
        : data.assets.find((a) => /setup/i.test(a.name) && /\.exe$/i.test(a.name));
      if (asset && asset.browser_download_url) {
        return res.redirect(302, asset.browser_download_url);
      }
    }
    return res.redirect(302, `https://github.com/${app.repo}/releases/latest`);
  }
};

/* Helper: send file to browser */
function send(res, buf, name, platform) {
  res.setHeader('Content-Type', TYPES[platform] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', buf.length);
  res.end(buf);
}
