# Private apps: setup and how it works

GitHub Pages is static, so it cannot keep a secret. The private flow therefore uses a small free backend, a Cloudflare Worker in `worker/`, that holds the requests, codes and your GitHub token. The public site on GitHub Pages only talks to it.

## The flow

1. A visitor taps a private app ("By request" badge) and lands on `request.html`.
2. They enter name, WhatsApp number and email. The Worker saves the request and the page opens WhatsApp with a message to **your** number (request ID, name, number, email, device).
3. You open `admin.html`, sign in, and press **Approve and create link** on that request.
4. The admin page gives you a unique link and a random code, plus a **Send on WhatsApp** button that opens a chat with that person's number, message already written.
5. The person opens the link, enters the code and their WhatsApp number, and the Worker hands them short-lived download buttons.

Protection on the unlock page: the code is random and stored only as a hash; code and number must both match; 5 wrong tries lock the link; links expire (1 to 30 days) and have a download limit; you can cancel any access at any time; download buttons expire after 10 minutes.

## Important: what is and is not enforced

- **The files must not be public.** Your `MelekhYomi/ecclessia-releases` repo is public today, so anyone can download its installers straight from GitHub and skip all of this. Make the repo **private** (Settings, Danger Zone, Change visibility). The Worker uses a read-only token to fetch files, so private repos work fine.
- **"Only that number can open the link" is checked by the person typing their number, not by WhatsApp.** A website cannot see which WhatsApp account opened a link. If someone forwards the link, the code and the number, they can use it. The code, the limited downloads, the expiry and Cancel access are what limit that. Sending the link and the code as two separate messages makes forwarding a little harder. Real number verification needs the WhatsApp Business API (a one-time code sent to the number), which is a paid, larger setup.
- You send the WhatsApp messages yourself. The site only opens WhatsApp with the text filled in. It cannot send messages by itself.

## One-time setup (about 20 minutes)

1. **Private repo token.** GitHub, Settings, Developer settings, Fine-grained tokens. Give it access to only the private release repo(s), permission **Contents: Read-only**.
2. **Cloudflare.** Create a free account, then in the `worker/` folder:
   ```
   npm install -g wrangler
   wrangler login
   wrangler kv namespace create DB      # paste the printed id into wrangler.toml
   wrangler secret put ADMIN_PASSWORD   # the password for admin.html
   wrangler secret put SESSION_SECRET   # any long random string
   wrangler secret put GITHUB_TOKEN     # token from step 1
   ```
3. Edit `worker/wrangler.toml`: `SITE_URL` (your Pages URL), `ALLOWED_ORIGIN` (your Pages origin), `ADMIN_WHATSAPP` (your number, digits only with country code), and `PRIVATE_APPS`.
4. `wrangler deploy`. Copy the `https://twistore-api....workers.dev` URL it prints.
5. Put that URL in `config.js` and push the site to GitHub Pages.

Release files are matched exactly as on the public side: `.apk` for Android and a name containing `Setup` ending in `.exe` for Windows. Publish a GitHub Release in the private repo with those files.

## Adding another private app

1. Add an entry to `apps.json` with `"access": "private"` and **no `repo` field** (the repo name stays out of the public site):
   ```json
   { "id": "my-private-app", "name": "My Private App", "tagline": "...", "description": "...",
     "icon": "icons/my-private-app.svg", "access": "private", "platforms": ["windows"], "tags": ["..."] }
   ```
2. Add it to `PRIVATE_APPS` in `wrangler.toml` and run `wrangler deploy`:
   ```
   PRIVATE_APPS = '{"ecclessia":{"name":"Ecclessia","repo":"MelekhYomi/ecclessia-releases"},"my-private-app":{"name":"My Private App","repo":"owner/private-repo"}}'
   ```

Public apps keep working exactly as before.

## Files

| File | Purpose |
| --- | --- |
| `request.html`, `gate.js` | Request form and WhatsApp hand-off |
| `get.html`, `gate.js` | Code and number check, then downloads |
| `admin.html`, `admin.js` | Your admin screen (not linked anywhere; bookmark it) |
| `config.js` | Worker URL |
| `worker/` | The API: requests, codes, links, limits, file delivery |
