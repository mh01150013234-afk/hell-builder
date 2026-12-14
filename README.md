# Hell Builder

Mobile-first Arabic app builder. Pick modules from a catalog, set name/color/logo,
press build, and GitHub Actions produces a real installable APK.

## Layout

- `catalog.json` — the module catalog the builder shows. Add native modules here
  (they must exist in `hell-app-template/app/src/main/assets/modules/<id>.js`),
  or add them from the app's "add module" screen (those become `custom-*` entries).
- `web/` — the builder web app deployed on Vercel (`public/` + `api/` functions).

## Env vars (Vercel)

- `GITHUB_TOKEN` — token with `repo` + `workflow` on the account that owns the repos
- `GITHUB_OWNER` — default `mh01150013234-afk`
- `TEMPLATE_REPO` — default `hell-app-template`
- `CATALOG_REPO` — default `hell-builder` (this repo)

## How a build works

1. `POST /api/build` creates a repo from `hell-app-template` (template repo).
2. Commits `hell.config.json` (app name, accent, logo, ordered module ids).
3. Dispatches the `Build APK` workflow.
4. `tools/generate.py` inside the build turns the config into the actual app
   (assets, manifest permissions, app name, launcher icon) and Gradle builds
   `app-debug.apk`, which is published as a release asset.
5. `GET /api/status?repo=owner/repo` reports progress and the APK link.
