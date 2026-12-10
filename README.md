# Study Sync

Find the best time for your study group to meet before the January exams. Each member marks their free time on a weekly grid; the app overlays everyone's availability as a live heatmap, suggests the best session times and lets the group confirm a session.

Built for the Internet Programming course at UACS.

- **Deployed URL:** _not deployed yet (planned before Dec 14 checkpoint)_
- **Stack:** Angular 22 (standalone, signals, strict TS), Supabase (Postgres + RLS + Realtime + anonymous auth), SCSS + CSS Grid, Vitest, Netlify.

## Setup

Requirements: Node.js 22.22.3+ / 24.15+ / 26+ (required by Angular CLI 22).

```bash
npm install
npm start          # dev server on http://localhost:4200
```

## Environment variables

Copy `.env.example` to `.env` and fill in the values from Supabase (Project Settings → API):

| Variable | Meaning |
|---|---|
| `SUPABASE_URL` | Project URL, e.g. `https://xyz.supabase.co` |
| `SUPABASE_ANON_KEY` | Public anon key |

`npm start`, `npm run build` and `npm test` first run `scripts/set-env.mjs`, which writes the gitignored `src/environments/environment.ts`. Locally a missing value only warns; on Netlify (`NETLIFY=true`) it fails the build.

The anon key is shipped to the browser and is public by design. Data is protected by row-level security in Postgres, not by keeping this key secret.

## Tests

```bash
npm test           # Vitest via ng test
```

## Deploy

_Added with the Netlify setup step._

## AI tools used

- **Claude Code (Opus)**, directed by [`CLAUDE.md`](CLAUDE.md), the instruction file containing my spec and working rules.
  - Scaffolding: ran `ng new` and removed the template demo content.
  - Env config: build-time script that turns env vars into `environment.ts`.
  - _More entries are added as the project progresses._

All AI output is reviewed by me before each commit; see [`DEVLOG.md`](DEVLOG.md) for where it helped and where it got things wrong.
