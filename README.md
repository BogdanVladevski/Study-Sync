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

_Added in the next step (Supabase config)._

## Tests

```bash
npm test           # Vitest via ng test
```

## Deploy

_Added with the Netlify setup step._

## AI tools used

- **Claude Code (Opus)**, directed by [`CLAUDE.md`](CLAUDE.md), the instruction file containing my spec and working rules.
  - Scaffolding: ran `ng new` and removed the template demo content.
  - _More entries are added as the project progresses._

All AI output is reviewed by me before each commit; see [`DEVLOG.md`](DEVLOG.md) for where it helped and where it got things wrong.
