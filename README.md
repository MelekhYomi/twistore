# twiStore

A download shelf for our Android and Windows apps. Static pages, vanilla JS, plus small Vercel functions for downloads, counts and feedback. No build step.

## Run it

Open it through any static server (the page reads `apps.json`, so `file://` will not work):

```
python3 -m http.server 8080
```

Then visit http://localhost:8080/.

The pages work there, but the `/api` routes need Vercel's runtime. For the full experience, install the CLI (`npm i -g vercel`) and run `vercel dev` in this folder.

## Deploy to Vercel

The repository is ready for Vercel with no build step:

1. In Vercel, choose **Add New → Project** and import this GitHub repo.
2. Leave **Framework Preset** as *Other*, **Build Command** and **Output Directory** empty, and deploy.
3. The site is served from the repo root. `vercel.json` makes files in `downloads/` download instead of opening in the browser, and keeps `apps.json` fresh.

For a preview before pushing, install the CLI (`npm i -g vercel`), run `vercel` in this folder, and open the URL it prints. Use `vercel --prod` for the production domain.

The 43 MB TidyUp APK is served as a static file. If you later publish TidyUp as a GitHub release, add its `.apk` asset and remove the `downloads` block from `apps.json` — GitHub will then handle the bandwidth and version history.

## Deploy to GitHub Pages

Push this folder to a repository, then go to Settings, Pages, and pick the branch and folder. All links are relative, so it works from a sub-path such as `https://you.github.io/twistore/`.

## Add a new app (one step)

Add one object to `apps.json` and drop its square icon into `icons/`:

```json
{
  "id": "my-app",
  "name": "My App",
  "tagline": "One line shown on the card.",
  "description": "Paragraph one.\nParagraph two.",
  "icon": "icons/my-app.png",
  "repo": "owner/repo",
  "platforms": ["android", "windows"],
  "tags": ["tag", "another"],
  "links": { "web": "https://example.org", "docs": "https://example.org/docs" }
}
```

`links`, `web` and `docs` are optional. Do not add version numbers or download URLs for GitHub-hosted apps: they are read from GitHub at runtime.

If a repo has no release yet (or you want to ship a file yourself), add a `downloads` object. twiStore then offers that file directly, and still uses GitHub when a release appears:

```json
"downloads": {
  "android": {
    "url": "downloads/TidyUp-0.4.0.apk",
    "version": "0.4.0",
    "size": 43543937
  }
}
```

`version` and `size` are optional; `size` is in bytes and is only used to label the button. Keys can be `android`, `windows` or both. Put the file in `downloads/`.

## How downloads are found

The page reads `https://api.github.com/repos/{repo}/releases/latest` and picks:

- Android: the asset whose name ends in `.apk`
- Windows: the asset whose name contains `Setup` and ends in `.exe`

If the request fails (offline, or GitHub's limit of 60 requests an hour per visitor is hit), the buttons say "Latest version" and open `https://github.com/{repo}/releases/latest`. If the repo has no release, the app shows "No downloads yet".

An app can also have a `downloads` object for files hosted here. Those files are offered when there is no release, when a platform is missing from a release, or when the release lookup fails. A release still wins when it has a matching file.

Every download button points at `/api/download?id=...&p=...`. The function resolves the storage path on the server, so the path never appears in the page, in the HTML, or in a download link. GitHub-hosted assets redirect to GitHub; local or private files are served by the function.

## Downloads, likes and feedback

The detail page shows a download count, a like button, and a feedback form. Data lives in a **private GitHub repository** as one JSON file, so there is no database to run. Without configuration the extra panels are simply hidden.

1. Create a private repo (for example `your-account/twistore-data`).
2. Create a personal access token with **Repo** scope.
3. In Vercel → Project Settings → Environment Variables, add the variables from `.env.example`. At minimum: `STORE_REPO`, `STORE_TOKEN`, `STORE_PATH`.
4. Redeploy. The first download, like or feedback writes `store.json` into the private repo.

Likes are limited to one per browser with an HttpOnly cookie. Feedback has a length limit and a honeypot field. Counts update on each download request.

### Hiding the files themselves

To keep APKs and installers out of the public repository, use a second private repo:

1. Create a private repo for files and add `FILES_REPO` and `FILES_TOKEN`.
2. Generate a key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
3. Encrypt each file: `node scripts/encrypt-file.js app.apk app.apk.bin KEY_BASE64`.
4. Upload the `.bin` to the private repo and map it in `PRIVATE_FILES`, for example `{"tidyup:android":{"path":"tidyup.apk.bin","encrypted":true}}`. Add `FILE_ENCRYPTION_KEY` in Vercel.

The function fetches the file with the token, decrypts it in memory, and streams it to the visitor. The browser only ever sees `/api/download?...`. Object storage such as Cloudflare R2 or Vercel Blob with signed URLs is another option; it avoids holding large files in function memory.

## Screens

| File | Screen |
| --- | --- |
| `index.html` | Store front. Search and filter state: `index.html?q=timer&platform=android`. Empty state: `index.html?q=zzz` |
| `app.html?id=rhema-class-timer` | App detail (Android and Windows) |
| `app.html?id=tidyup` | App detail (Android) |
| `about.html` | About and support. Contact: Abayomi Dele, WhatsApp 07068561873 |
| `404.html` | Not found. GitHub Pages serves it automatically for unknown URLs |
| `states.html` | Reference for the skeleton, error and empty states |

## Notes

- Icons live in `icons/` and must be square. `icons/tidyup.svg` is drawn from the app's own launcher icon.
- `downloads/TidyUp-0.4.0.apk` is a debug build from the TidyUp project and is not in the repository yet. Until it is uploaded (or mapped in `PRIVATE_FILES`), TidyUp's download returns "not available yet". A signed release is preferable for sharing.
- `MelekhYomi/tidyup` is not public yet, so TidyUp's "Source on GitHub" and docs links will work once the repo exists.
- Colours, spacing, radius and type scale live in `tokens.css`. Dark mode follows the device setting.
