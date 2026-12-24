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

## 2026-12-10: Schema + row-level security

- One migration with the 4 tables, RLS on all of them, and two RPCs. Every policy has a comment explaining it.
- **Recursion trap:** a `members` SELECT policy that queries `members` makes Postgres re-apply the policy inside itself ("infinite recursion detected in policy"). Fixed with a `security definer` helper `is_group_member()` that reads `members` without RLS.
- **Tightened the spec:** "members insert where `user_id = auth.uid()`" alone would let anyone who knows a group's UUID join without the invite code. Direct inserts are now only allowed for the group's creator; everyone else goes through `join_group()`, which checks the code.
- RLS controls *rows*, not *columns*: a member could have moved their own row into another group by updating `group_id`. Added column-level `UPDATE` grants (e.g. members can only update `display_name`).
- `create_group()` is security *invoker* (RLS still applies); it only exists to make "insert group + insert me as member" one transaction. `join_group()` is security *definer* because the joiner can't see the group yet.
- Invite code = 10 hex chars from a random UUID (~1e12 combinations), so it can't be guessed.
- RLS test (`supabase/tests/rls_test.sql`) impersonates users by setting `request.jwt.claims` + `role authenticated`, the same way PostgREST does. Runs in `begin … rollback`, so there's no leftover test data.
- No local Postgres (Docker wasn't running), so the agent couldn't run the SQL itself. I ran the migration and the test in the Supabase SQL editor of the real project: all checks passed.

## 2026-12-10: Anonymous auth + route guards

- `AuthService.ensureSession()` reuses the stored session or calls `signInAnonymously()`. It shares one in-flight promise, because two guards in the same navigation could otherwise each create a separate anonymous user (covered by a test).
- `sessionGuard` sits on a componentless parent route, so it runs once for every page. `memberGuard` redirects non-members to `/not-a-member`, a page that explains why (including the "identity lives in this browser" caveat). The guard is only UX; RLS is the real protection.
- A malformed group id in the URL makes Postgres return error `22P02` (invalid uuid). That's treated as "not a member" rather than a crash.
- **AI mistake:** the first version of `memberGuard` called `inject()` after an `await`. Angular's injection context only exists synchronously, so that would have thrown at runtime. The build doesn't catch it; it was spotted in review and fixed by injecting everything first.
- Failed navigations (e.g. offline during sign-in) show an alert with Retry in the app shell instead of a blank page.
- Turned on `withComponentInputBinding()`: route params arrive as signal inputs (`id = input.required<string>()`) instead of going through `ActivatedRoute`.
- Home and group pages are deliberately placeholders until the next step.

## 2026-12-10: My groups + create group

- `AsyncState`: one shared component for loading / error + Retry / empty / content, so no screen hand-rolls these states. Error uses `role="alert"` (announced immediately) and loading uses `role="status"` (polite). Error takes priority over loading, so a failed reload still shows the error.
- `GroupService` holds "my groups" as three signals (list, loading, error). I considered Angular's `resource()` API, which does the same in less code, but stayed with plain signals because every step is visible and easy to explain.
- The "my groups" query has no `user_id` filter: RLS already limits `groups` to the ones I'm in. `members(count)` lets PostgREST count members per group in the same request.
- `GroupList` is purely presentational (input in, links out). That keeps it testable without Supabase.
- Create form: reactive forms with validation messages linked through `aria-describedby`/`aria-invalid`. It calls the `create_group` RPC, then navigates to the new group.

## 2026-12-10: Join by invite link

- `/join/:inviteCode` asks only for a display name and calls `join_group()`. An unknown code is raised by the database with code `P0002`; `GroupService.join()` turns that into an `InvalidInviteError`, so the page can tell "bad link" apart from "network problem".
- Decided not to show the group name before joining: RLS hides it, and a "preview by code" RPC would be one more way to read group data.
- After joining, navigation uses `replaceUrl` so Back doesn't return to the join form.
- Group page: header with name/course/exam date and a "Copy invite link" button (with an `aria-live` "Copied!" confirmation). Its details are page-local signals, not service state, because no other screen needs them.
- **Bug found by a test:** `Validators.required` accepts `"   "`. A whitespace-only name passed the form, then the trimmed empty string was rejected by the DB check, and the user saw only a generic error. Added a shared `notBlank` validator and used it in both the join and create-group forms.

## 2026-12-10: Slot utilities + AvailabilityGrid component

- `core/scheduling/slots.ts` (pure TS, no Angular): slot index = `day * 48 + halfHour`, Monday 00:00 = 0, matching the DB `valid_slots` check. `weekStartOf()` uses local date fields instead of `toISOString()`, which converts to UTC and can shift the date around midnight. Tests cover Sunday → previous Monday and the year boundary.
- `AvailabilityGrid` is presentational: slots in, `slotsChange` out, never saves. That makes it easy to test, and lets it render someone else's data read-only.
- **Pointer:** one Pointer Events path for mouse and touch. The first cell pressed decides the mode for the whole drag (pressing a free cell erases, pressing an empty cell paints), and the result is emitted once on release, not per cell, so a drag becomes one save.
  - **Touch gotcha:** touch pointers are implicitly captured by the element the finger started on, so every `pointermove` targets that first cell. Fix: release the capture on `pointerdown` and find the cell under the finger with `document.elementFromPoint`.
  - `touch-action: none` only when editable, otherwise a read-only grid would block page scrolling on phones.
- **Keyboard:** roving tabindex (one cell has `tabindex=0`), arrows move, Space/Enter toggles. ARIA: `role=grid/row/gridcell`, `aria-selected`, and labels like "Tuesday 14:00–14:30, free". Shift+arrow range selection is planned for the accessibility pass.
- Rows are separate CSS grids with identical columns instead of `display: contents`, which has a history of dropping ARIA roles in some browsers.
- Wrote the roving tabindex by hand: the CDK `FocusKeyManager` only handles 1-D lists, not a 2-D grid. CDK will still be used for things like live announcements later.
- Small slip: the test helper first typed its target as `Element`, so passing `document` failed type-checking; widened it to `EventTarget`.

## 2026-12-10: Saving my availability

- `AvailabilityService` loads the group's members and everyone's slots for one week, and saves my own slots with an `upsert` on `(member_id, week_start)`.
- **Optimistic + debounced:** the grid updates immediately, and the save fires 500 ms after the last change, so a burst of clicks is one request.
- **Only one save in flight.** Two parallel upserts could reach the server out of order and leave the older version stored. Edits made during a save are sent right after it finishes.
- The pending save remembers *its own* week, so clicking "next week" within 500 ms still saves to the week that was edited (there's a test for this).
- A failed save stays pending and shows "Not saved. Retry". Leaving the page triggers `flush()`, so the last edit isn't lost.
- `load()` uses an increasing token: if you click through weeks quickly, a slow, older response is discarded instead of overwriting the newer week.
- Week navigation on the group page (‹ / ›), defaulting to the current week.
- Not done yet: Supabase responses are untyped (`any`). Generated database types would catch column-name typos; noted as a possible improvement.

## 2026-12-10: Basic group heatmap

- `countFreePerSlot()` (pure, in `core/scheduling/`) counts free members per slot. The suggestion algorithm will reuse it.
- `shadeLevel()` maps counts to 5 shades *relative to group size*, so "3 free" means everyone in a group of 3 but not in a group of 8. Single-hue green scale, so the order reads without telling colours apart; white text on the two darkest shades for contrast.
- The heatmap is a semantic `<table>` (column/row headers, caption), not a second interactive grid: it's read-only, and screen readers already know how to navigate tables. Each cell has a label like "Tuesday 14:00–14:30: 2 of 3 free (Ana, Bogdan)".
- Members with nothing saved this week are listed as "Not filled in" rather than silently counted as busy, as the spec asks.
- It's `computed` from the same signals as my grid, so my edits show up instantly. Other members' edits appear after a reload until Realtime is added (Dec 20).
- **Mistakes:** my first test expected 2 of 3 members to be the 3rd shade, but by the thirds rule it's the 2nd; the test was wrong, not the code. The names list built with `@for` rendered stray spaces ("Bogdan,   Cveta"); joining the names in TS fixed it.

## 2026-12-10: Netlify deploy setup

- `netlify.toml` holds the build command, publish dir (`dist/study-sync/browser`; Angular's application builder puts the static files in `browser/`) and `NODE_VERSION = 26`, because Angular 22 doesn't build on Netlify's older default Node.
- `public/_redirects` (`/* /index.html 200`) is the SPA fallback: without it, refreshing `/groups/<id>` or opening an invite link would 404, because those files don't exist on the server. Files in `public/` are copied into the build output as-is (checked in `dist/`).
- Supabase keys are Netlify environment variables, not in the repo. `set-env.mjs` fails the build if they're missing.

## 2026-12-10: Live on Netlify

- Deployed at https://study-sync-i0ru.netlify.app/ with the Supabase keys set as Netlify environment variables. Checked on the live site: creating a group, joining via invite link in a private window, and refreshing on a deep link (no 404 thanks to `_redirects`).
- All Dec 14 checkpoint items are done: setup, migration + RLS, anonymous auth, routing, groups + join, my grid saving real data, basic heatmap, deploy.

## 2026-12-10: Redesign, part 1: UACS design tokens + sidebar shell

- Decided to redesign. Layout/feel inspired by the Dribbble shot "Teacher Availability Calendar" (warm off-white background, white sidebar with pill-shaped active item, big titles, soft cards). Colours from UACS's own site.
- **Getting the UACS colours:** the agent's web-page reader only returned the page text, with no CSS. Downloading the raw stylesheet found UACS's actual variables: `--color-primary: #b40e2c`, `--color-primary-dark: #8f0b23`, `--color-primary-light: #f9e7ea`, a yellow accent, and Gotham + Butler fonts. Gotham needs a paid licence, so I use Montserrat (a free look-alike) and Fraunces as a serif for titles, echoing Butler.
- All colours, radii, shadows and fonts are CSS variables in `styles.scss`. Components should use them instead of raw hex values, so the next restyle is a one-file change.
- **AI mistake:** the first focus ring was UACS yellow. It looked good but is only ~1.7:1 against white, below the 3:1 a focus indicator needs. Switched to dark crimson with a white gap.
- Sidebar: brand, "My groups", a link per group (initial badge, active pill), and my short anonymous id ("your identity lives in this browser"). It collapses to a top bar under 900px.
- **Gotcha:** the sidebar is outside the router outlet, so it renders *before* `sessionGuard` signs in, and the `anon` role can't read groups. It now waits for `userId()` in an `effect` before loading (tested). `create()`/`join()` reload the list so the sidebar shows new groups.
- Bundle-size warning: the initial bundle went from 490.6 kB to 509 kB (126 kB gzipped transfer), over Angular's default 500 kB warning. Most of it is supabase-js, which the guards need at startup anyway. Raised the *warning* budget to 600 kB; the 1 MB error limit is unchanged.
- The pages themselves still use the old colours; they're restyled in the next two steps.

## 2026-12-10: Redesign, part 2: home, join and not-member pages

- Home: page header (eyebrow, serif title, subtitle), group cards on the left and a sticky "Create a group" card on the right, stacking below 1100px.
- Group cards: crimson initial badge, course, member count and an **exam countdown pill** ("Exam in 41 days"), which turns crimson in the last week. `daysUntil()` (in `shared/dates.ts`) compares local calendar dates and rounds the result, so the time of day and the 23-hour day of a daylight-saving change can't make it off by one (tested).
- Moved the form, field and error styles that were duplicated in three components into `styles.scss`, all using tokens.
- AsyncState: soft cards (dashed border for empty, crimson tint for errors) and a small spinner, slowed down for users with `prefers-reduced-motion`. Card hover lift is also turned off for them.
- Join and not-member pages are centered cards with an icon.
- Slip: I first put an inline `style=` on the not-member button, then moved it into a class so all styling lives in stylesheets.

## 2026-12-10: Redesign, part 3: group page, grid and heatmap

- Group page layout follows the reference: a main column (my availability, group heatmap) and a right panel (invite card, members). Below 1200px the panel moves under the main column.
- New `MemberList` component: initials avatars, "(you)" listed first, and a *Filled in / Not filled in* pill per member for the current week. The "not filled in" text moved here from the heatmap so it isn't shown twice (the test moved with it).
- Grid and heatmap share one SCSS partial (`_week-grid.scss`) for the day headers (day name over the date number in a circle, today in solid crimson, like the reference's date chips) and time labels, so the two line up.
- Slots are drawn as small rounded blocks with 3px gaps; free slots are solid crimson.
- **Heatmap colour decision:** crimson scale, darker = more people free. Red can read as "bad/busy", but it keeps the whole app on-brand, and the legend ("Nobody → Everyone free") plus per-cell labels make the meaning explicit. The darkest two shades reuse `--c-primary`/`--c-primary-dark` with white text (≥ 6:1).
- Week navigation: icon buttons around the date range, and a "This week" shortcut when you've moved away.
- Cleanup: raw hex values repeated across components (`#6b4f00`, `#e3f3e9`) became tokens (`--c-accent-text`, `--c-success-light`). The only raw colours left are the two intermediate heatmap tints.

## 2026-12-24: The slot-finding algorithm

- Feedback after the checkpoint: "Nothing pushed since 10 December. Live updates and session suggestions are still to come." Fair: no work happened between Dec 10 and today. Picking it up now to finish before Dec 27.
- `core/scheduling/suggest.ts`, pure TS. For each day, slide a window of `duration / 30` slots. It can't cross midnight because the last start is `48 - length`. Keep the window if at least `minAttendees` members are free in **every** slot. There's a cheap pre-check on the per-slot counts first, then an exact check of who is free for the whole window.
- **Ranking:** attendees (desc), then the unsociable-hours penalty (half-hours before 08:00 / after 22:00), then the earlier slot. I put the penalty *before* the date, which differs from the order in my spec: with date first, the penalty would almost never decide anything, because two windows rarely share both attendee count and start time.
- **Overlaps:** pick greedily from the ranking and skip any candidate on the same day that overlaps a picked one or is at most 30 minutes from it. Greedy order means the better of two close candidates is always the one kept.
- Members with nothing saved this week are returned as `notFilledIn`, separate from `busy`, as the spec asks. `minAttendees: 0` is treated as 1.
- **A test caught a bug in my own rule.** My first rule merged only overlapping or back-to-back windows. I wrote a test expecting a 10:00–13:00 block to give one suggestion, which was wrong too: 10:00 and 12:00 are different options. Fixing the test then showed the algorithm suggesting 10:00–11:00 *and* 11:30–12:30, only 30 minutes apart, which the spec says count as one. Changed the rule to "gap ≤ 30 min = same suggestion".
- Complexity: ≤ 336 windows × 16 slots × members. Recomputing on every change is fine, so I didn't optimise (spec: only if measurably slow).

## 2026-12-24: Suggestions on the group page

- "Best times to meet" card: choose a session length (30 min – 4 h) and a minimum number of people. Suggestions are a `computed` over the availability signals, so they update whenever anyone's slots, the members or the controls change.
- `SuggestionList` (presentational) turns member ids into names and shows "Can come", "Can't come" and "Not filled in" as a description list, numbered 1–3. The end time comes from the window *length*, so a session ending at midnight reads "24:00" instead of "00:00".
- The empty state explains *why* there's nothing ("No time this week works for at least 2 people…") and what to try.
- The "Schedule this" button only appears when the parent sets `canSchedule`. That keeps this commit free of a button that does nothing; sessions come next.
- Test slip: `<dt>Can come</dt><dd>Ana</dd>` has no whitespace between the tags, so matching on `textContent` saw "Can comeAna". The tests now read the dt/dd pairs, which is more precise anyway.

## 2026-12-24: Sessions

- `SessionService` (signals): upcoming sessions of the group, plus `create` / `get` / `delete`. "Upcoming" means *not ended yet*: the query fetches sessions starting up to 8 h ago (the max length) and the client drops the ones already over, so a session in progress still shows.
- "Schedule this" opens `SessionForm` in a **CDK Dialog**, where the spec's CDK requirement actually pays off: focus is trapped inside, Escape closes it, and focus returns to the button that opened it. The topic field gets initial focus with `cdkFocusInitial`.
- Start time: `slotStartDate()` builds the local date-time from calendar fields (not by adding milliseconds, which a daylight-saving week would shift), then `toISOString()` stores it in UTC so everyone sees the same moment.
- `SessionCard` (date tile, time, place, "in 3 days") in an "Upcoming sessions" card on the group page. It shows the exam countdown above the list, as the spec asks.
- `/groups/:id/sessions/:sessionId` (behind `memberGuard`): details, who scheduled it, and who is free then according to their grid (it loads that week's availability, reusing `AvailabilityService`). Only the creator sees "Delete". RLS enforces it anyway: anyone else's delete affects 0 rows, which the service turns into an error.
- Slips: Sass refused `@use '@angular/cdk'` at the bottom of `styles.scss` (`@use` must come first). I also wrote a `.filter(x => x % 48 >= 0)` that was always true, and copied a local-date formatter twice; removed the first and moved the second into `shared/dates.ts`.

## 2026-12-24: Live updates (Supabase Realtime)

- Migration `20261224120000_realtime.sql` adds `availability`, `members` and `sessions` to the `supabase_realtime` publication. Realtime checks each subscriber's RLS SELECT policy, so nobody receives rows from groups they're not in.
- `availability` has no `group_id`, so it can't be filtered by group on the server. The service receives the changes RLS allows and keeps only those for members of the open group and the week on screen. Members and sessions are filtered server-side with `group_id=eq.<id>`.
- **Ignore my own echo:** when my save comes back as a change event, it may be older than edits I've made since, so the event would undo them. My own grid stays the source of truth in this tab (tested). Downside: the same person in two tabs won't see their own edits sync; acceptable.
- On reconnect after an error, the service reloads once, because changes made while offline are never sent. A "Live" / "Reconnecting…" indicator shows on the heatmap card.
- Sessions: any change reloads the (short) list, which is simpler than patching it.
- Subscriptions live in an `effect` with `onCleanup`, so they're removed when you switch group or leave the page.
- **Bug I caught in review:** a DELETE event only carries the primary key `(member_id, week_start)`. The first version deleted the member's slots from the *visible* week whatever week was deleted. Now it checks the week first (tested).

## 2026-12-24: Shift+arrow range selection

- Shift+arrows select a *rectangle* from the anchor (the cell where Shift was first pressed) to the focused cell, and spread the **anchor's state** over it: mark one cell free with Space, then Shift+arrow to extend it; start from an empty cell to clear a range instead. Same idea as the pointer drag, where the first cell decides paint vs. erase.
- The range is recomputed from the slots as they were when Shift was pressed, so arrowing back shrinks it and restores the cells it no longer covers. Releasing Shift (`keyup.shift`) ends the range.
- Every step emits one change; the 500 ms debounced save turns a quick sequence into one request.
- Tests: rectangle fill, shrinking back, clearing from an empty anchor, and a new range after Shift is released. The test host feeds emitted slots back in as the input, like the real page does.
- Netlify told me I've used 50% of the free build credits; every push to `main` is a build. From here I commit per step but push only once at the end.

## 2026-12-24: Mobile layout: one day at a time

- Under 700px the grid and heatmap show **one day**, with a 7-button day picker above each, starting on today. CDK `BreakpointObserver` turns the media query into a signal (`toSignal`), so the template can switch between `[0..6]` and `[selectedDay]`.
- Grid and heatmap got a `days` input; the grid's column count follows it through a CSS variable (`[style.--days]`). Left/right arrows move between the *visible* days only, and if the focused cell's day gets hidden, the Tab stop moves to the same time on the visible day (tested).
- Day picker = toggle buttons with `aria-pressed`, not ARIA tabs: one picker controls two views (grid + heatmap), which doesn't fit the one-tab-one-panel pattern.
- Slip: I first committed a broken placeholder test to the working tree (the render helper didn't expose what it needed). Replaced it with a real test before committing.

## 2026-12-24: Accessibility and error-state pass

Went through every screen looking for silent failures and keyboard gaps:
- **Copy invite link** could fail silently (clipboard permissions, insecure context). It now shows a message and selects the link so you can press Ctrl+C.
- The suggestions, heatmap and members cards rendered *nothing* while loading or after an error. They now go through `AsyncState` (loading text, or error + Retry) like everything else.
- Sidebar: shows "Couldn't load your groups" instead of an empty list.
- **Skip link** ("Skip to content") as the first focusable element, so keyboard users don't tab through the sidebar on every page. It focuses `<main>` in code instead of following `#main`, which the router would treat as navigation.
- **Focus after navigation:** an SPA doesn't move focus like a full page load does, so keyboard and screen-reader users stayed on the link they had clicked. `<main tabindex="-1">` now gets focus after each in-app navigation (not on the first load).
- Already in place from earlier steps: labelled form fields with `aria-describedby` errors, `role=alert`/`status` messages, `aria-live` save state, the grid's ARIA labels and roving tabindex, the CDK dialog focus trap, a focus ring with ≥ 3:1 contrast, and `prefers-reduced-motion` handling.
- Slip: one of my edits left an `@if` block where an `</app-async-state>` should be; counting opening vs. closing tags caught it before the build did.

## 2026-12-24: Extra feature: session RSVPs

Picked from four options (RSVPs, add-to-calendar, copy last week, study plan to the exam) because it reuses the project's hard rule instead of side-stepping it: everyone sees the answers, only you can change yours, enforced in the database.
- **Table** `rsvps (session_id, member_id, status)`, primary key on the pair, so one answer per member per session. RLS: read if you're in the session's group; write only if the member row is yours **and** the session is in that member's group. Without the second part I could pair my member row from group X with a session of group Y. A column grant allows updating `status` only.
- **Dead end:** the plan was a plain client upsert. But supabase-js/PostgREST upserts write *every* sent column in `DO UPDATE SET`, and the column grant forbids updating `session_id`/`member_id`, so it would have failed with "permission denied". Replaced with `set_rsvp(session, status)`, a **security invoker** function (RLS still applies) that looks up my member row from `auth.uid()` and only updates the status. The client never sends a member id.
- **RLS test** extended: B answers and changes their mind (same row), can read A's answer, can't update/delete/overwrite it; an outsider can't read RSVPs, can't answer from their own group's member row, and `set_rsvp` refuses them.
- **UI:** two toggle buttons (`aria-pressed`) and three lists. The answer shows straight away (optimistic) and is rolled back with an error if the database refuses it. Changes from others arrive via Realtime: the session page listens to that session's RSVPs; the group page listens to all RSVPs (no `group_id` column to filter on; RLS limits it to my groups) and reloads the list, which embeds the answers with `rsvps(member_id, status)`.
- Whoever schedules a session is answered as "going" right after creating it. If that fails the session is still created; they can answer on its page.
- The "no answer" list hints "free by grid" for people whose availability covers the session, so you know whom to nudge.
- Tests: summary helper (order, nobody answered, answers from people who left), `withRsvp`, the card's going count, and the session page (shows lists, saves, rolls back). 93 tests. Not pushed yet: the migration has to run in Supabase first, and each push costs a Netlify build.

## 2026-12-24: Example group for first-time visitors

Goal: someone opening the app for the first time (e.g. the professor) shouldn't have to create a group and find friends before seeing anything.
- **This breaks a rule from my own spec** ("real data only: no seed or placeholder records"). I decided the demo is worth it and recorded the exception in CLAUDE.md. I kept it contained: no rows in any migration; each visitor gets a **private copy** made on demand; it's clearly labelled as an example.
- First try was a one-off SQL script with fake auth users behind each member, run by hand. Dropped it: it only gave *me* a demo, not every new visitor.
- **Made-up members have no login.** `members.user_id` became nullable, with a check that it's null *only* when `is_example` is true. No RLS policy had to change: every write policy compares `user_id` with `auth.uid()`, and NULL never equals anything, so nobody can edit those members. The unique `(group_id, user_id)` ignores NULLs, so a group can have eight of them.
- `create_example_group(name, week_start, tz)` is **security definer** (it inserts member rows without a user, which `members_insert` forbids), but only ever creates a group owned by the caller. It's idempotent (returns the existing one) and takes an advisory lock so two tabs can't create two. The client sends its local Monday and time zone because the server can't know them; the Monday is validated.
- Random availability: weekday afternoons/evenings and weekend mornings for this and next week, so the heatmap and suggestions have real overlaps. The example session's RSVPs match the grid: free for the whole session = going.
- Home page: if loading my groups succeeded and I have none, it opens the example and shows a hint. It doesn't try after a failed load (I might have groups), and a failure shows an error with Try again.
- The visitor is called "Guest": "You" rendered as "You (you)" in the member list.
- **Mistakes:** one test asserted the RPC was called with no arguments (it's called with the name and Monday); and when fixing a timing issue in the tests, a search-and-replace also rewrote the line *inside* my `settle()` helper, so it called itself forever and every test timed out. I blamed `setTimeout` first before reading the helper.
- RLS test: created once per user (second call returns the same id), eight example members, their availability can't be edited, no member without a user can be inserted directly, and another user can't see my example group. 97 tests.
