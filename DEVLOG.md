# Development log

## 2026-12-10: Project scaffold

- Wrote the spec as a prompt for Claude Code (committed as `CLAUDE.md`). After re-reading the course guidelines I added a "working agreement": the agent stops after every step for my review, and I make the commits, so the history reflects real steering.
- Scaffolded with Angular CLI 22.3 (standalone, strict, SCSS, Vitest, no SSR).
  - SSR rejected: the app is fully behind anonymous auth and talks to Supabase from the browser, so server rendering gives nothing and complicates hosting on Netlify as a static SPA.
- **Stuck:** the first `ng new` failed because Angular 22 needs Node ≥ 22.22.3 and I had 22.14. Options were downgrading to Angular 21 or upgrading Node; I upgraded (winget installed the current LTS, Node 26.15) because the spec says "latest Angular".
- **AI mistake:** the agent's first scaffold attempt was interrupted, which left a corrupted npx cache (`Cannot find module 'ajv'`). It had also told me winget would install Node 24, but the current LTS is 26. Fixed by clearing that one npx cache folder and re-running.
- Removed generated scaffolding I won't use: the 350-line welcome template, its stylesheet and the generated `app.spec.ts` (it only tested the welcome title).
- With no spec files left, `ng test` errors out ("No tests found"). Instead of keeping the boilerplate test, I added a small test that the shell renders the home link and the `<main>` landmark.
- Added `.env*` to `.gitignore` before any Supabase keys exist.
- Decided defaults: slots cover the whole day (48 × 7 = indexes 0–335, Monday 00:00 = 0) and the grid displays 07:00–23:00. `week_start` = Monday in local time.

## 2026-12-10: Supabase env config

- Added `@supabase/supabase-js` and a `SUPABASE` injection token holding the one client. Using DI rather than a global import means services can get a fake client in tests.
- Angular can't read env vars at build time, so `scripts/set-env.mjs` writes a gitignored `environment.ts` from `SUPABASE_URL` / `SUPABASE_ANON_KEY`. It runs automatically through npm `prestart`/`prebuild`/`pretest`.
  - Rejected: `fileReplacements` with a committed `environment.prod.ts`, because that would put the key in git. Rejected `dotenv`: Node's built-in `process.loadEnvFile` does the same with no dependency.
  - Missing keys only warn locally (so tests run without a project) but fail the build on Netlify, so a misconfigured deploy can't go out silently.
- Learned: the anon key is not a secret. It's in every browser bundle anyway, and the real protection is RLS. That's why the RLS migration is the next step.
- npm 11 now blocks package install scripts by default and warned about esbuild/lmdb/@parcel/watcher. These are Angular build tooling, which already works with the prebuilt binaries, so I left them blocked.
