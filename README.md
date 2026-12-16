# twiStore

A static download shelf for our Android and Windows apps. HTML, CSS and vanilla JS. No build step, no backend.

## Run it

Open it through any static server (the page reads `apps.json`, so `file://` will not work):

```
python3 -m http.server 8080
```

Then visit http://localhost:8080/.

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

An app can also have a `downloads` object for files hosted in this repository. Those files are offered when the repo has no release, when a platform is missing from a release, or when GitHub cannot be reached. The GitHub release still wins when it is available and has a matching file.

## Screens

| File | Screen |
| --- | --- |
| `index.html` | Store front. Search and filter state: `index.html?q=timer&platform=android`. Empty state: `index.html?q=zzz` |
| `app.html?id=rhema-class-timer` | App detail (GitHub releases for Android and Windows) |
| `app.html?id=tidyup` | App detail (locally hosted APK) |
| `about.html` | About and support. Edit the support line to name your real contact |
| `404.html` | Not found. GitHub Pages serves it automatically for unknown URLs |
| `states.html` | Reference for the skeleton, error and empty states |

## Notes

- Icons live in `icons/` and must be square. `icons/tidyup.svg` is drawn from the app's own launcher icon.
- `downloads/TidyUp-0.4.0.apk` is a debug build copied from the TidyUp project. Replace it with a signed release when one is available, and update the URL and size in `apps.json`.
- `MelekhYomi/tidyup` is not public yet, so TidyUp's "Source on GitHub" and docs links will work once the repo exists. The APK download works now.
- Colours, spacing, radius and type scale live in `tokens.css`. Dark mode follows the device setting.
