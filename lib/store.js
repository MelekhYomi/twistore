/* Private JSON store for twiStore stats. Uses a GitHub repo so no database is needed. */
const REPO = process.env.STORE_REPO;
const TOKEN = process.env.STORE_TOKEN;
const FILE = process.env.STORE_PATH || 'store.json';

const blank = () => ({ apps: {} });

async function request(path, options = {}) {
  if (!REPO || !TOKEN) throw new Error('Store is not configured');
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${encodeURIComponent(path)}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'twistore',
      ...(options.body ? { 'Content-Type': 'application/json' } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  if (r.status === 404 && !options.method) {
    const e = new Error('Not found'); e.status = 404; throw e;
  }
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  return r.json();
}

async function read() {
  try {
    const d = await request(FILE);
    return JSON.parse(Buffer.from(d.content.replace(/\s/g, ''), 'base64').toString('utf8'));
  } catch (e) {
    if (e.status === 404 || e.message === 'Not found') return blank();
    throw e;
  }
}

async function write(data) {
  const content = Buffer.from(JSON.stringify(data, null, 2)).toString('base64');
  let sha;
  try { sha = (await request(FILE)).sha; } catch (e) { /* first write */ }
  const body = { message: 'Update twiStore stats', content };
  if (sha) body.sha = sha;
  await request(FILE, { method: 'PUT', body });
}

function entry(data, id) {
  data.apps[id] = data.apps[id] || { downloads: 0, likes: 0, feedback: [] };
  const e = data.apps[id];
  e.downloads = Number(e.downloads) || 0;
  e.likes = Number(e.likes) || 0;
  if (!Array.isArray(e.feedback)) e.feedback = [];
  return e;
}

const trim = (value, max) => String(value == null ? '' : value).trim().slice(0, max);

module.exports = { read, write, entry, trim, configured: () => !!(REPO && TOKEN) };
