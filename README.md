# twiStore

A download shelf for the Android and Windows apps I build. Static pages, vanilla JS, small Vercel functions for counts and feedback, and a Cloudflare Worker for private app access. No build step.

## Run it

Open it through any static server (the pages read `apps.json`, so `file://` will not work):

```
python3 -m http.server 8080
```

Then visit http://localhost:8080/.

The `/api` routes need a serverless runtime. For the full experience, install the CLI (`npm i -g vercel`) and run `vercel dev` in this folder.

## Deploy to Vercel

The repository is ready for Vercel with no build step:

1. In Vercel, choose **Add New → Project** and import this GitHub repo.
2. Leave **Framework Preset** as *Other*, **Build Command** and **Output Directory** empty, and deploy.
3. The site is served from the repo root. `vercel.json` sets headers for `downloads/` and `apps.json`.

For a preview before pushing, run `vercel` in this folder, or `vercel --prod` for production.

## Add a new app (one step)

Add one object to `apps.json` and drop its square icon into `icons/`:

```json
{
  "id": "my-app",
  "name": "My App",
  "tagline": "One line shown on the card.",
  "description": "Paragraph one.\nParagraph two.",
  "icon": "icons/my-app.svg",
  "repo": "owner/repo",
  "platforms": ["android", "windows"],
  "tags": ["tag", "another"],
  "links": { "web": "https://example.org", "docs": "https://example.org/docs" }
}
```

`links`, `web` and `docs` are optional. Do not add version numbers or download URLs for GitHub-hosted apps: they are read from GitHub at runtime.

## Private apps

Add `"access": "private"` and leave out `repo`:

```json
{
  "id": "my-private-app",
  "name": "My Private App",
  "tagline": "...",
  "description": "...",
  "icon": "icons/my-private-app.svg",
  "access": "private",
  "platforms": ["windows"],
  "tags": ["..."]
}
```

Private cards show a "By request" badge and open `request.html` instead of the detail page. See [PRIVATE-ACCESS.md](PRIVATE-ACCESS.md) for the flow and the one-time Worker setup (Cloudflare KV, admin password, GitHub token).

## Downloads, likes and feedback

The detail page of a public app shows a download count, a like button and a feedback form. Data lives in a **private GitHub repository** as one JSON file, so there is no database to run. Without configuration these panels stay hidden.

1. Create a private repo (for example `your-account/twistore-data`).
2. Create a personal access token with **Repo** scope.
3. In Vercel → Project Settings → Environment Variables, add the variables from `.env.example` (`STORE_REPO`, `STORE_TOKEN`, `STORE_PATH`).
4. Redeploy. The first download, like or feedback writes `store.json` into the private repo.

Likes are limited to one per browser with an HttpOnly cookie. Feedback has a length limit and a honeypot field.

## How public downloads work

The page reads `https://api.github.com/repos/{repo}/releases/latest` and picks:

- Android: the asset whose name ends in `.apk`
- Windows: the asset whose name contains `Setup` and ends in `.exe`

If the request fails (offline, or GitHub's limit of 60 requests an hour per visitor is hit), the buttons say "Latest version" and open the repo's latest release page. If the repo has no release, the app shows "No downloads yet".

Download buttons point at `/api/download?id=...&p=...`. That function counts the download, serves a locally listed file if there is one, and otherwise redirects to the GitHub asset. Private apps are refused there; they use the Worker.

## Android app

`android/` is a small WebView app for twiStore itself (package `com.twistore.app`, no libraries). It opens the live store, keeps twiStore and worker pages inside the app, opens WhatsApp links in WhatsApp, and hands APK downloads to Android's DownloadManager.

Build it from the `android` folder (JDK 17+ and Android SDK 34 needed):

```
gradlew.bat :app:assembleDebug
```

The APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`. `local.properties` holds the SDK path and is not committed.

Release builds are signed with `android/keystore/twistore-release.jks`; the passwords are in `android/keystore.properties`. Both are git-ignored. **Back them up somewhere safe**: an update can only install over the old app if it is signed with the same key. Build one with:

```
gradlew.bat :app:assembleRelease
```

It lands in `android/app/build/outputs/apk/release/app-release.apk`. Copy it to `downloads/twistore.apk` and update the size in `apps.json`.

## Screens

| File | Screen |
| --- | --- |
| `index.html` | Store front. Search and filter state: `index.html?q=timer&platform=android`. Empty state: `index.html?q=zzz` |
| `app.html?id=...` | Public app detail |
| `request.html?id=...` | Access request for a private app |
| `get.html?t=...` | Unlock page for a personal download link |
| `admin.html` | Your admin screen (not linked anywhere; bookmark it) |
| `about.html` | About and contact |
| `404.html` | Not found |
| `states.html` | Reference for the skeleton, error and empty states |

## Files

| Path | Purpose |
| --- | --- |
| `app.js` | Store front and public app detail |
| `gate.js` | Request form and unlock page logic |
| `admin.js` | Admin screen logic |
| `config.js` | Worker URL used by the private pages |
| `worker/` | Cloudflare Worker API (requests, codes, links, limits, file delivery) |
| `api/` | Vercel functions (downloads, stats, likes, feedback) |
| `lib/store.js` | Small GitHub-backed JSON store used by `api/` |

## Notes

- Icons live in `icons/` and must be square.
- Colours, spacing, radius and type scale live in `tokens.css`. Dark mode follows the device setting.
