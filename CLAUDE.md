# Prompt for Claude Code — Study Sync

You are helping me build Study Sync, my frontend project for the Internet Programming course at UACS. The full proposal is summarised below. Treat it as the spec. Where something is unclear, ask me before guessing.

## What the app does

Study Sync helps my study group find the best times to meet before the January exams. Each member marks their free time on a weekly grid. The app overlays everyone's availability as a live heatmap, suggests the best session times, and lets the group confirm a session.

## Hard rule: each user has their own identity

A user can only create, edit or delete their own availability. They can see everyone in their group, but they must never be able to change another member's slots. This has to be enforced in the database, not only in the UI.

How to do it:

- Use Supabase Anonymous Sign-In (`supabase.auth.signInAnonymously()`). Joining a group still only needs a display name, as the proposal says, but every person gets a real `auth.uid()` that persists in their browser session.
- Add `user_id uuid not null references auth.users` to `members`, with a unique constraint on `(group_id, user_id)`. One auth user is one member per group.
- `availability` rows belong to a member. Primary key `(member_id, week_start)`.
- Row-level security on every table, with no table left open:
  - groups: readable by members of the group; insert by any authenticated user; update only by the creator (add `created_by uuid`).
  - members: readable by members of the same group; insert only where `user_id = auth.uid()`; update/delete only of your own row.
  - availability: readable by members of the same group; insert/update/delete only where the member row's `user_id = auth.uid()`.
  - sessions: readable and insertable by members of the group; update/delete only by whoever created it (`created_by`).
- Joining by invite code: use a security definer Postgres function `join_group(invite_code text, display_name text)` so people can't list all groups to find codes.
- In the UI, the AvailabilityGrid is editable only for the current user. Other members appear in the heatmap and suggestion lists only, read-only. Do not build any "edit as" or member switcher.
- Write the RLS policies as a SQL migration in `supabase/migrations/`, and add a short test script or SQL check showing that user B's update to user A's availability is rejected.
- Mention in the README that anonymous identity is tied to the browser: clearing storage or switching device means a new member. (A "claim with email" upgrade is a possible nice-to-have; don't build it unless I ask.)

## Tech stack (from the proposal, don't change it)

- Angular (latest), standalone components, TypeScript strict mode
- State: Angular Signals (`signal`, `computed`) in a few injectable services: GroupService, AvailabilityService, SessionService, plus an AuthService for the anonymous identity. No NgRx.
- Supabase (Postgres + Realtime) called directly from the browser with the anon key + RLS. URL and key come from environment variables at build time. Never commit secrets.
- Angular CDK for focus management and keyboard handling
- Vitest for unit and component tests
- SCSS + CSS Grid
- Netlify hosting, auto-deploy from main, SPA fallback via `_redirects`

## Data model

| Table | Fields |
|---|---|
| groups | id, name, course, exam_date, invite_code, created_by |
| members | id, group_id, user_id, display_name |
| availability | member_id, week_start, slots (int[] of 30-min slot indexes) |
| sessions | id, group_id, start_time, duration_minutes, topic, location, created_by |

Real data only: no seed or placeholder records in the app or the migrations.

## Routes

- `/` my groups (groups where I'm a member)
- `/groups/:id` my editable grid + group heatmap + suggestions
- `/groups/:id/sessions/:sessionId` session details
- `/join/:inviteCode` enter display name, join

Add a route guard that ensures an anonymous session exists, and that a user who isn't a member of a group gets a clear message instead of the group page.

## Components (5–7 reusable, required)

AvailabilityGrid, GroupHeatmap, SuggestionList, SessionCard, SessionForm, GroupList, JoinGroup, and a shared AsyncState for loading / empty / error with retry.

## Must-have features

- Groups with invite links; joining needs only a display name.
- Weekly grid of 30-minute slots. Click or drag to mark free time. Works with mouse, touch (one Pointer Events code path) and keyboard: arrows to move, Space to toggle, Shift+arrows to select a range. ARIA label per slot (e.g. "Tuesday 14:00–14:30, free").
- Live heatmap: each slot shaded by how many members are free. Updates in real time via Supabase Realtime.
- Suggested times: top 3 slots for a chosen session length and minimum attendance, showing who can and can't come.
- Sessions: confirm a suggestion with topic and location; list upcoming sessions with a countdown to the exam date.
- Responsive: full week on desktop, one day with day tabs on mobile.

## The slot-finding algorithm

Put it in `src/app/core/scheduling/` as pure TypeScript with no Angular imports:

1. Each member's availability = a set of 30-min slot indexes for the week.
2. Count members free per slot (this also feeds the heatmap).
3. Slide a window the length of the session across each day; keep windows where at least `minAttendees` are free in every slot.
4. Rank: more attendees first, then earlier date, then a penalty for very early or late hours.
5. Return the top 3, each with lists of who can and can't attend.

Edge cases to handle and test: nobody free; windows crossing midnight (don't allow them); overlapping candidates (suggestions 30 minutes apart count as one, keep the better); members who haven't filled in the grid yet (count them as "can't attend" and show them as "not filled in").

Start with a simple version that recomputes everything on each change. Only optimise to per-day recalculation if it's measurably slow.

## Tests (Vitest)

- Unit tests for the algorithm covering every edge case above
- Component tests for the grid's keyboard selection and for SuggestionList
- A test that the grid renders read-only when given another member's data

## How to work

- Work in small steps and make one commit per logical step, with clear messages. Don't squash everything into one commit.
- After each step, add a short dated entry to DEVLOG.md.
- Keep README.md current: setup, env vars, how to run tests, deploy notes, and an "AI tools used" section listing Claude Code and what it was used for. Commit this prompt as CLAUDE.md (the agent instruction file) so it's part of the repo, as the proposal promises.
- Run `ng build` and the tests before each commit. Don't leave the build broken.
- Explain any non-obvious decision in a code comment or the DEVLOG. I need to understand and defend every part of this in class.

## Order of work (matches my milestones)

- Checkpoint, Dec 14: project setup, Supabase migration with RLS, anonymous auth, routing, groups + join flow, my availability grid saving real data, basic heatmap, Netlify deploy.
- By Dec 20: algorithm + tests, suggestions, sessions, real-time updates.
- By Dec 27 (final): accessibility pass, mobile layout, all loading/empty/error states, final README and DEVLOG.

## Working agreement (added after reading the course guidelines)

- Stop after each logical step, summarise what changed and why, and wait for my review before the next step. I make (or explicitly approve) each commit.
- Draft DEVLOG entries honestly, including AI mistakes and dead ends; I edit them into my own words.
- Remove generated scaffolding I don't use (template content, boilerplate "should create" tests).
- For the hard part (the scheduling algorithm), explain the approach before writing it.

## Defaults agreed on Dec 10

- Slot indexes cover the full day: 48 slots/day × 7 days = 0–335 (Monday 00:00 = 0). The grid shows 07:00–23:00 by default.
- `week_start` is the Monday of the week, in the user's local time zone.
- No Supabase CLI locally: the RLS test is a SQL script runnable in the Supabase SQL editor inside `begin … rollback`.

## Changes decided on Dec 24

- **Exception to "real data only":** a first-time visitor (no groups) automatically gets their own "Example Group" with eight made-up members (first names only: Bogdan, Viktor, Andrej D., Vojdan, Dimitar, Davor, Matej, Andrej C.), random availability and one session with RSVPs, so they can try the app without creating a group. Contained: nothing is seeded by a migration; each visitor gets a private copy created on demand by `create_example_group()`; example members have no login (`user_id` null, `is_example` true), so RLS makes them read-only for everyone; the UI labels the group as an example.
- **Extra feature:** session RSVPs ("going" / "can't make it"), own answer only, enforced by RLS.
