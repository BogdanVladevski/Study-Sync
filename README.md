# Study Sync

Find the best time for your study group to meet before the January exams. Each member marks their free time on a weekly grid; the app overlays everyone's availability as a live heatmap, suggests the best session times and lets the group confirm a session.

Built for the Internet Programming course at UACS.

- **Deployed URL:** https://study-sync-i0ru.netlify.app/
- **Stack:** Angular 22 (standalone, signals, strict TS), Supabase (Postgres + RLS + Realtime + anonymous auth), SCSS + CSS Grid, Vitest, Netlify.

## Features

- **Example group on first visit.** A first-time visitor gets their own *Example Group* with eight made-up classmates and random availability, plus an upcoming session, so they can try the heatmap, suggestions and RSVPs without gathering a group first. The made-up members can't be edited by anyone.
- **Groups with invite links.** Create a group (name, course, exam date) and share its link; joining needs only a display name.
- **Weekly availability grid** of 30-minute slots (07:00–23:00): click or drag with mouse/touch, or use the keyboard (arrows, Space, Shift+arrows for a range). Saves automatically.
- **Live heatmap** of how many members are free in each slot, updated in real time.
- **Suggested times:** the top 3 slots for a chosen session length and minimum attendance, with who can come, who can't and who hasn't filled in.
- **Sessions:** confirm a suggestion with topic and location, see upcoming sessions with countdowns to them and to the exam, and open session details.
- **RSVPs:** on a session, answer "I'm going" or "Can't make it". Everyone sees live who's coming, who isn't and who hasn't answered (with a hint if their grid says they're free). Session cards show how many are going; whoever schedules a session counts as going.
- **Responsive:** full week on desktop, one day with day buttons on phones.
- **Own data only:** you can see your group but can only change your own availability, enforced by row-level security in the database.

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
5. SQL editor: run [`supabase/migrations/20261224130000_rsvps.sql`](supabase/migrations/20261224130000_rsvps.sql) for session RSVPs.
6. SQL editor: run [`supabase/migrations/20261224140000_example_group.sql`](supabase/migrations/20261224140000_example_group.sql) for the example group.
7. SQL editor: run [`supabase/tests/rls_test.sql`](supabase/tests/rls_test.sql). It must end with `ALL RLS CHECKS PASSED`. It runs in a rolled-back transaction, so it leaves no data.

### Identity and security

- Everyone signs in anonymously: joining a group only needs a display name, but each browser gets a real Supabase user id.
- **Your identity is tied to this browser.** Clearing site data, using private mode or switching device makes you a *new* member, and you can no longer edit your old availability.
- Row-level security enforces in the database that you can only change your own availability, member row, sessions and RSVPs. You answer through `set_rsvp(session, status)`, which looks up your member row from your user id, so there is no member id to forge. See the comments in the migration.

## Architecture

```
src/app/
  core/            services, models and pure logic (no UI)
    scheduling/    slots.ts, heatmap.ts, suggest.ts: pure TS, no Angular imports
    auth/ groups/ availability/ sessions/   services holding state as signals
  features/        reusable components (AvailabilityGrid, GroupHeatmap, SuggestionList,
                   SessionCard, SessionForm, GroupList, JoinGroup, MemberList, DayPicker)
  pages/           routed pages that wire services to components
  shared/          AsyncState, Sidebar, validators, date helpers
supabase/          SQL migrations (schema, RLS, realtime) and the RLS test
```

- **State management:** Angular signals in a few injectable services (`AuthService`, `GroupService`, `AvailabilityService`, `SessionService`). Each holds a little state (a list, a loading flag, an error) and derived values are `computed`, e.g. the suggestions recompute whenever availability changes. That's enough for an app this size; a store library like NgRx would add actions/reducers without solving a problem we have.
- **Components are presentational** where possible (inputs in, outputs out) and pages own the data flow, which makes components easy to test with plain data.
- **Routes:** `/`, `/groups/:id`, `/groups/:id/sessions/:sessionId`, `/join/:inviteCode`. A `sessionGuard` signs in anonymously before any page; a `memberGuard` sends non-members to an explanation page.

## The hard part: finding the best times

[`core/scheduling/suggest.ts`](src/app/core/scheduling/suggest.ts) is pure TypeScript:

1. Each member's availability is a set of slot indexes (`day * 48 + halfHour`, Monday 00:00 = 0).
2. Count members free per slot (shared with the heatmap).
3. For each day, slide a window of the session's length; it never crosses midnight. Keep windows where at least the minimum number of people are free in **every** slot.
4. Rank by attendees, then fewer half-hours outside 08:00–22:00, then earlier in the week.
5. Pick greedily, skipping windows that overlap or are within 30 minutes of a better one, until there are 3.

Members with nothing saved for the week are reported as "not filled in" rather than busy. Everything is recomputed on each change: at most 336 windows × 16 slots × members, which is instant.

## Tests

```bash
npm test           # Vitest via ng test: unit + component tests
```

97 tests, including:
- the algorithm's edge cases: nobody free, midnight, overlapping and 30-minutes-apart candidates, members who haven't filled in, ranking and penalty;
- the grid: keyboard navigation, Space, Shift+arrow ranges, pointer click and drag, read-only mode for another member's data, the one-day mobile view;
- `AvailabilityService`: debounced and serialized saving, retry, live updates (other weeks, own echo, strangers);
- RSVPs: the going / not going / no answer split, and the session page saving an answer straight away and rolling it back if refused;
- the home page: an example group on the first visit only, not after a failed load, and an error with retry;
- `SuggestionList`, `SessionForm`, `SessionCard`, `JoinGroup`, `AsyncState`, the guards and `AuthService`, each against fakes (no network).

The database rules are tested separately by [`supabase/tests/rls_test.sql`](supabase/tests/rls_test.sql).

## Accessibility

Semantic landmarks with a skip link, focus moved to the page after navigation, labelled form fields with linked error messages, a keyboard-operable grid (roving tabindex, an ARIA label per slot), a focus-trapped CDK dialog, announced loading/save/error states, focus rings with ≥ 3:1 contrast, and reduced motion honoured.

## Known limitations

- Identity is per browser (see above); there's no "claim with email" upgrade.
- Times are stored in UTC and shown in each viewer's local time. The weekly grid itself is in local time, so a group spread over time zones would see shifted grids.
- Each visitor's example group stays in the database (one per browser identity, never more). There's no clean-up job; deleting a group isn't in the app.
- The same person in two tabs doesn't see their own edits sync between tabs (the app ignores the echo of its own saves on purpose; see DEVLOG).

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
  - Scheduling algorithm and its edge-case tests (after I approved the design).
  - Suggestions, sessions (CDK dialog), Supabase Realtime subscriptions, Shift+arrow ranges, the mobile one-day layout, and the accessibility/error-state pass.
  - Drafting README and DEVLOG entries, which I edited.

Every step is a separate commit so it can be reviewed on its own; [`DEVLOG.md`](DEVLOG.md) records where the AI helped and where it got things wrong.
