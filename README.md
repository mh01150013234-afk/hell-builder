# Hell Builder

Mobile-first Arabic app builder. Pick modules from a catalog, set name/color/logo,
press build, and GitHub Actions produces a real installable APK.

Live: https://hell-builder.vercel.app

## Layout

- `catalog.json` — the module catalog the builder shows. Native modules must exist in
  `hell-app-template/app/src/main/assets/modules/<id>.js`; modules added from the app's
  "add module" screen are saved here as `custom-*` entries.
- `index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest` — the builder UI
  (static, served from the project root by Vercel).
- `api/` — serverless functions: `catalog`, `modules` (add), `build`, `status`, `asset`
  (serves template assets to the live preview), `_gh` (shared GitHub helper).

## Env vars (Vercel, production)

- `GITHUB_TOKEN` — token with `repo` + `workflow` on the account that owns the repos
- `GITHUB_OWNER` — default `mh01150013234-afk`
- `TEMPLATE_REPO` — default `hell-app-template`
- `CATALOG_REPO` — default `hell-builder` (this repo)

## How a build works

1. `POST /api/build` creates a repo from `hell-app-template` (template repo), waits for
   the template copy to land, commits `hell.config.json`, verifies it, then dispatches
   the `Build APK` workflow.
2. `tools/generate.py` in the build turns that config into the app: only the selected
   modules' assets, their manifest permissions, app name, accent, launcher icon.
3. Gradle builds `app-debug.apk` (signed with the debug key, v2 scheme) and publishes it
   as a release asset.
4. `GET /api/status?repo=owner/repo` reports progress and the APK link.

## Deploy

    npx vercel --prod --yes

(project `hell-builder`, env vars above must exist first)
