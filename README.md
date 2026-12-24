# Study Sync

Find the best time for your study group to meet before the January exams. Each member marks their free time on a weekly grid; the app overlays everyone's availability as a live heatmap, suggests the best session times and lets the group confirm a session.

Built for the Internet Programming course at UACS.

- **Deployed URL:** https://study-sync-i0ru.netlify.app/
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

## Database (Supabase)

1. Create a Supabase project.
2. Authentication → Sign In / Providers → enable **Anonymous Sign-Ins**.
3. SQL editor: run [`supabase/migrations/20261210120000_init_schema_rls.sql`](supabase/migrations/20261210120000_init_schema_rls.sql).
4. SQL editor: run [`supabase/migrations/20261224120000_realtime.sql`](supabase/migrations/20261224120000_realtime.sql) to turn on live updates.
5. SQL editor: run [`supabase/tests/rls_test.sql`](supabase/tests/rls_test.sql). It must end with `ALL RLS CHECKS PASSED`. It runs in a rolled-back transaction, so it leaves no data.

### Identity and security

- Everyone signs in anonymously: joining a group only needs a display name, but each browser gets a real Supabase user id.
- **Your identity is tied to this browser.** Clearing site data, using private mode or switching device makes you a *new* member, and you can no longer edit your old availability.
- Row-level security enforces in the database that you can only change your own availability, member row and sessions. See the comments in the migration.

## Tests

```bash
npm test           # Vitest via ng test
```

## Deploy

Hosted on **Netlify**, auto-deployed from `main`.

- Build settings live in [`netlify.toml`](netlify.toml): `npm run build`, publish `dist/study-sync/browser`, Node 26.
- Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` under Site configuration → Environment variables. The build fails on purpose if they're missing.
- [`public/_redirects`](public/_redirects) is the SPA fallback, so deep links such as `/join/<code>` work on refresh.

## AI tools used

- **Claude Code (Opus)**, directed by [`CLAUDE.md`](CLAUDE.md), the instruction file containing my spec and working rules.
  - Scaffolding: ran `ng new` and removed the template demo content.
  - Env config: build-time script that turns env vars into `environment.ts`.
  - Database: drafted the schema, RLS policies and the SQL test proving user B can't modify user A's availability.
  - Auth: AuthService, route guards and their tests (with a fake Supabase client).
  - My groups screen: AsyncState, GroupList, create-group form and their tests.
  - Join flow: JoinGroup page, invite link on the group page, tests.
  - Availability grid: slot utilities and AvailabilityGrid (pointer + keyboard) with tests.
  - Saving availability: AvailabilityService (debounced, serialized saves) and its tests.
  - Heatmap: counting function, GroupHeatmap component and tests.
  - Deploy: Netlify config and SPA fallback.
  - Redesign: UACS colour tokens (extracted from uacs.edu.mk's CSS), sidebar layout, restyled pages.
  - _More entries are added as the project progresses._

All AI output is reviewed by me before each commit; see [`DEVLOG.md`](DEVLOG.md) for where it helped and where it got things wrong.
