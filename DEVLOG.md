# Development log

My notes on how Study Sync was built, step by step, including what went wrong. I built it with Claude Code (see "AI tools used" in the README); these entries were drafted with it from our work sessions and then edited. Where the AI got something wrong, I say so.

## 2026-12-10: Project scaffold

- I wrote the whole spec as a prompt for Claude Code and committed it as `CLAUDE.md`. After reading the course guidelines again I added a "working agreement": the agent stops after each step so I can review it before anything is committed.
- Created the project with Angular CLI 22.3: standalone components, strict mode, SCSS, Vitest. No server-side rendering. Everything is behind a login and talks to Supabase from the browser, so SSR would only make hosting harder.
- **Stuck right away:** `ng new` failed because Angular 22 needs Node 22.22.3 or newer and I had 22.14. I could go back to Angular 21 or update Node. The spec says "latest Angular", so I updated Node (winget installed the current LTS, 26.15).
- **AI mistake:** Claude Code said winget would install Node 24, but the current LTS is 26. Its first scaffold attempt also got interrupted and left a broken npx cache (`Cannot find module 'ajv'`). Clearing that one cache folder fixed it.
- Deleted the generated stuff I don't need: the big welcome page, its styles and the test that only checked the welcome title.
- With no tests left, `ng test` fails with "No tests found". Instead of keeping the boilerplate test, I added a small real one: the app shell shows the home link and a `<main>` area.
- Added `.env*` to `.gitignore` before I had any Supabase keys.
- Decided: a week has 48 half-hour slots per day × 7 days (numbers 0–335, Monday 00:00 = 0). The grid shows 07:00–23:00. A week starts on Monday in my local time.

## 2026-12-10: Supabase config

- Added `supabase-js`. There's one client, provided through Angular's dependency injection, so tests can swap in a fake one.
- Angular can't read environment variables at build time, so a small script (`scripts/set-env.mjs`) writes `environment.ts` from `SUPABASE_URL` and `SUPABASE_ANON_KEY`. That file is gitignored, and the script runs automatically before `start`, `build` and `test`.
  - I didn't use a committed `environment.prod.ts`, because the key would end up in git. I didn't add `dotenv` either; Node can read `.env` files by itself now.
  - Missing keys only give a warning on my machine, so tests still run, but they fail the build on Netlify, so a broken deploy can't go out unnoticed.
- Something I learned: the anon key isn't actually secret. It ends up in every browser anyway. What protects the data is row-level security, which is why that was the next step.
- npm 11 blocks install scripts by default and warned about a few build tools. The build works without them, so I left it like that.

## 2026-12-10: Database tables + row-level security

- One migration with the four tables, row-level security (RLS) on all of them, and two database functions. Every rule has a comment explaining it.
- **Recursion problem:** a rule on `members` that looks up `members` makes Postgres apply the same rule again inside itself ("infinite recursion detected in policy"). Fixed with a helper function, `is_group_member()`, that is allowed to read `members` without RLS.
- **Made it stricter than my spec:** "you can insert a member row if `user_id` is you" would let anyone who knows a group's id join without the invite code. Now only the group's creator can add themselves directly; everyone else has to go through `join_group()`, which checks the code.
- RLS decides which *rows* you can change, not which *columns*. Without extra limits, a member could move their own row into another group by changing `group_id`. So members can only update `display_name`, and similar limits are set for the other tables.
- `create_group()` runs with the caller's own permissions, so RLS still applies; it only exists so that "create the group" and "add me as a member" happen together. `join_group()` runs with extra permissions (security definer) because someone who isn't in the group yet can't see it.
- Invite codes are 10 random characters (about a trillion options), so they can't be guessed.
- The RLS test (`supabase/tests/rls_test.sql`) pretends to be different users, the same way Supabase does for real requests, and rolls everything back at the end so no test data is left behind.
- Docker wasn't running, so the agent couldn't test the SQL itself. I ran the migration and the test in the Supabase SQL editor: everything passed.

## 2026-12-10: Anonymous login + route guards

- `AuthService` reuses the saved session or signs in anonymously. Two guards in the same navigation could otherwise create two anonymous users at once, so they share one sign-in (there's a test for this).
- `sessionGuard` runs once for every page. `memberGuard` sends people who aren't in a group to a page that explains why, including that their identity only lives in this browser. The guard is only for a nicer experience; RLS is what actually protects the data.
- A broken group id in the URL makes Postgres return an "invalid uuid" error. The app treats that as "not a member" instead of crashing.
- **AI mistake:** Claude Code's first `memberGuard` called `inject()` after an `await`. Angular only allows `inject()` before that point, so it would have crashed at runtime, and the build doesn't catch it. It was spotted in review and fixed.
- If navigation fails (for example offline during sign-in), the app shows an error with a Retry button instead of a blank page.
- Route parameters now arrive directly as component inputs, which is shorter than reading them from `ActivatedRoute`.

## 2026-12-10: My groups + create a group

- `AsyncState` is one shared component for loading, error with Retry, empty, and content, so every screen handles these the same way. Errors are announced to screen readers immediately; loading messages are announced politely.
- `GroupService` keeps "my groups" in three signals: the list, a loading flag and an error. Angular's newer `resource()` would be shorter, but plain signals are easier to follow.
- The "my groups" query doesn't filter by user, because RLS already only returns my groups. The member count comes back in the same request.
- `GroupList` only displays what it's given, so it can be tested without Supabase.
- The create form shows validation messages that screen readers connect to the right field. It calls `create_group` and then opens the new group.

## 2026-12-10: Joining with an invite link

- `/join/:inviteCode` only asks for a display name. A wrong code comes back from the database with its own error code, so the page can say "this link doesn't work" instead of a general network error.
- I decided not to show the group name before joining. RLS hides it, and an extra "preview" function would be one more way to read group data.
- After joining, the join page is replaced in the browser history, so Back doesn't return to the form.
- The group page shows name, course and exam date, plus a "Copy invite link" button with a "Copied!" message.
- **Bug found by a test:** Angular's `required` validator accepts a name that is only spaces. It then failed in the database with a generic error. Added a `notBlank` validator and used it in both forms.

## 2026-12-10: The availability grid

- `slots.ts` has the slot maths in plain TypeScript: slot = day × 48 + half-hour, matching the database check. Finding a week's Monday uses local dates, not `toISOString()`, because that converts to UTC and can jump a day around midnight. Tested with Sunday and the new year.
- `AvailabilityGrid` only shows slots and reports changes; it never saves anything itself. That makes it easy to test and lets it show someone else's slots read-only.
- **Mouse and touch** use the same code (Pointer Events). The first cell you press decides whether the drag marks or clears, and the change is sent once at the end of the drag, so one drag means one save.
  - **Touch problem:** on touch screens every move event goes to the cell the finger started on. Fixed by releasing that and asking the browser which cell is under the finger.
  - Scrolling is only blocked while editing, otherwise a read-only grid would stop the page from scrolling on phones.
- **Keyboard:** arrows move, Space or Enter toggles, and only one cell is in the Tab order. Every cell has a screen-reader label like "Tuesday 14:00–14:30, free".
- The keyboard handling is written by hand, because the Angular CDK helper only handles lists, not 2-D grids.
- Small slip: a test helper had a type that was too narrow, so it got widened.

## 2026-12-10: Saving my availability

- `AvailabilityService` loads the group's members and everyone's slots for one week, and saves my own slots.
- The grid updates instantly, and the save happens half a second after the last click, so lots of clicks become one request.
- **Only one save at a time.** Two saves at once could arrive in the wrong order and leave the older one stored. Anything changed during a save is sent right after it.
- If you switch weeks within that half second, the edit is still saved to the week you edited (tested).
- A failed save shows "Not saved. Retry", and leaving the page saves whatever is still waiting.
- If you click through weeks quickly, a slow old response can't overwrite the week you're looking at.
- Added ‹ and › buttons to change week, starting on the current week.
- Not done: the Supabase responses aren't typed. Generated database types would catch typos in column names.

## 2026-12-10: First version of the group heatmap

- `countFreePerSlot()` counts how many members are free in each slot. The suggestions reuse it later.
- The shade depends on the group size, so "3 free" is the darkest shade in a group of 3 but not in a group of 8.
- The heatmap is a normal table with headers, because it's read-only and screen readers already know how to read tables. Each cell has a label like "Tuesday 14:00–14:30: 2 of 3 free (Ana, Bogdan)".
- Members who haven't saved anything this week show as "Not filled in" instead of quietly counting as busy, as the spec asks.
- My own edits show up in the heatmap immediately. Other people's edits needed a reload until live updates were added.
- **Mistakes:** one test expected the wrong shade (the code was right, the test wasn't). The list of names also had extra spaces ("Bogdan,   Cveta"), which got fixed by joining the names in code.

## 2026-12-10: Netlify setup

- `netlify.toml` has the build command, the output folder and Node 26, because Netlify's default Node is too old for Angular 22.
- `public/_redirects` sends every URL to `index.html`. Without it, refreshing `/groups/<id>` or opening an invite link gives a 404, because those pages don't exist as files.
- The Supabase keys are Netlify environment variables, not in the repo, and the build fails if they're missing.

## 2026-12-10: Live on Netlify

- Deployed at https://study-sync-i0ru.netlify.app/. I checked creating a group, joining through the invite link in a private window, and refreshing on a deep link.
- Everything planned for the Dec 14 checkpoint was done: setup, database with RLS, anonymous login, routing, groups and joining, my grid saving real data, a basic heatmap, and the deploy.

## 2026-12-10: Redesign, part 1: UACS colours + sidebar

- I wanted it to look better. The layout is inspired by the Dribbble shot "Teacher Availability Calendar" (warm background, white sidebar, big titles, soft cards), and the colours come from the UACS website.
- Getting the real UACS colours: Claude Code's page reader only returned text, not styles, so it downloaded the site's CSS file instead and found the actual colours (crimson `#b40e2c` and its darker and lighter versions, plus a yellow accent). UACS uses the paid Gotham font, so I used Montserrat (free and similar) and Fraunces for titles.
- All colours, corner sizes, shadows and fonts are CSS variables in one file, so changing the look later is easy.
- **AI mistake:** the first focus outline was UACS yellow. It looked nice, but it's barely visible on white (contrast about 1.7:1; it should be at least 3:1). Changed it to dark crimson.
- Sidebar: logo, "My groups", one link per group, and my short anonymous id. On small screens it becomes a top bar.
- **Problem:** the sidebar loaded before the user was signed in, so it couldn't read any groups. It now waits until there's a user (tested).
- The bundle grew slightly over Angular's 500 kB warning, mostly because of supabase-js, which is needed at startup anyway. I raised the warning to 600 kB; the hard limit stayed at 1 MB.

## 2026-12-10: Redesign, part 2: home, join and not-a-member pages

- Home: a big title, group cards on the left and the "Create a group" form on the right (stacked on smaller screens).
- Group cards show the course, the member count and a countdown to the exam ("Exam in 41 days"), which turns crimson in the last week. The countdown compares calendar dates, so the time of day or a daylight-saving change can't make it a day off (tested).
- Form and error styles that were copied in three places now live in one shared stylesheet.
- Loading, empty and error states got proper styling, and animations slow down for people who turn on "reduce motion".
- Slip: one button first got an inline style; it was moved into the stylesheet like everything else.

## 2026-12-10: Redesign, part 3: group page, grid and heatmap

- The group page now has a main column (my grid, the heatmap) and a side panel (invite link, members). On smaller screens the panel moves underneath.
- New `MemberList`: avatars with initials, me first, and a "Filled in / Not filled in" label for this week.
- The grid and heatmap share the same day headers and time labels so they line up. Today's date is highlighted.
- **Colour decision:** the heatmap uses crimson, darker meaning more people are free. Red can look like "busy", but it keeps the app on-brand, and the legend ("Nobody → Everyone free") plus the labels make it clear.
- Week navigation got arrow buttons and a "This week" shortcut.
- Replaced repeated raw colour codes with the shared variables.

## 2026-12-24: The slot-finding algorithm

- Feedback after the checkpoint: "Nothing pushed since 10 December. Live updates and session suggestions are still to come." That was fair; I hadn't worked on it between Dec 10 and today. I picked it up again to finish before Dec 27.
- To get it finished today I loosened the working agreement: Claude Code went through the remaining steps and committed each one separately, and I tested the result on the live site afterwards instead of reviewing every step first.
- `suggest.ts` is plain TypeScript. For each day it slides a window the length of the session over the slots. It can't cross midnight because the window stops at the end of the day. A window counts if at least the minimum number of people are free for **all** of it.
- **Ranking:** most people first, then a penalty for very early or late hours (before 08:00 or after 22:00), then the earlier time. That's a different order from my spec, which had the date before the penalty. With the date first the penalty would almost never matter, because two windows rarely have the same number of people *and* the same start time.
- **Overlapping suggestions:** it picks the best one, then skips anything on the same day that overlaps it or starts within 30 minutes of it, then picks the next best, and so on. That way the better of two close options is always the one kept.
- People who haven't filled in this week are listed separately as "not filled in", not just as "can't come".
- **A test found a mistake in the AI's rule.** At first it only merged suggestions that overlapped or touched. While fixing a wrong test, we saw it suggest 10:00–11:00 *and* 11:30–12:30, only 30 minutes apart, which the spec says should count as one. Changed the rule to "30 minutes apart or less = the same suggestion".
- It's fast enough to recalculate on every change (at most a few hundred windows per week), so no optimisation was needed.

## 2026-12-24: Suggestions on the group page

- A "Best times to meet" card where you pick the session length (30 minutes to 4 hours) and the minimum number of people. The top 3 update whenever anyone's availability changes.
- `SuggestionList` shows who can come, who can't and who hasn't filled in. A session ending at midnight shows "24:00", not "00:00".
- If nothing fits, it says why and what to try instead.
- The "Schedule this" button only appeared once sessions existed, so there was never a button that did nothing.
- Test slip: the label and the names had no space between them in the HTML, so the test read "Can comeAna". The test now reads them separately.

## 2026-12-24: Sessions

- `SessionService` keeps the group's upcoming sessions and can create, open and delete them. A session that's still going counts as upcoming.
- "Schedule this" opens a form in a CDK dialog, which is where the CDK really helps: focus stays inside the dialog, Escape closes it, and focus goes back to the button afterwards.
- The start time is built from the calendar date and time, so a daylight-saving week can't shift it, and it's stored in UTC so everyone sees the same moment.
- Session cards (date, time, place, "in 3 days") on the group page, under the exam countdown.
- A session details page with who scheduled it and who is free then according to their grid. Only the creator sees "Delete", and the database blocks anyone else anyway.
- AI slips: a Sass `@use` line put in the wrong place, a filter that never filtered anything, and a date function copied twice. All cleaned up.

## 2026-12-24: Live updates (Supabase Realtime)

- A small migration turns on live updates for availability, members and sessions. Supabase still applies RLS, so nobody gets updates from groups they're not in.
- Availability can't be filtered by group on the server, so the app ignores changes for other groups and other weeks. Members and sessions are filtered on the server.
- **Ignoring my own changes:** when my save comes back as a live update, it can be older than what I've clicked since, so it would undo my latest clicks. The app ignores updates for my own grid (tested). Downside: the same person in two tabs won't see their own changes sync.
- After a lost connection it reloads once, because changes made while offline are never sent. A "Live" / "Reconnecting…" label shows on the heatmap.
- **Bug caught in review:** a delete event only says which member and week. The first version cleared that member's slots on whatever week was on screen. It now checks the week first (tested).

## 2026-12-24: Selecting a range with Shift+arrows

- Hold Shift and use the arrows to select a rectangle from where you started. The starting cell decides whether the range gets marked or cleared, just like dragging with the mouse.
- Going back with the arrows shrinks the range and restores the cells it no longer covers. Letting go of Shift ends the range.
- Quick key presses still turn into one save.
- Netlify said I had used 50% of the free build credits, and every push is a build. From here on I committed each step but only pushed once at the end.

## 2026-12-24: Mobile: one day at a time

- On screens under 700px the grid and heatmap show one day, with seven day buttons above them, starting on today.
- The arrow keys only move between visible days, and if the day you were on gets hidden, the keyboard focus moves to the visible day (tested).
- The day buttons are simple toggle buttons rather than tabs, because one set of buttons controls two views.
- AI slip: a broken placeholder test was written first; it was replaced with a real test before committing.

## 2026-12-24: Accessibility and error states

Went through every screen looking for things that fail silently or don't work with the keyboard:
- **Copy invite link** could fail without any message. Now it says so and selects the link so you can copy it yourself.
- The suggestions, heatmap and member cards showed nothing at all while loading or after an error. They now use `AsyncState` like everything else.
- The sidebar says "Couldn't load your groups" instead of showing an empty list.
- A **"Skip to content"** link lets keyboard users jump past the sidebar.
- **Focus after navigation:** in a single-page app focus doesn't move when the page changes, so keyboard and screen-reader users stayed on the link they had clicked. The main area now gets focus after each navigation.
- AI slip: an edit removed a closing tag; it was caught before the build.

## 2026-12-24: Extra feature: session RSVPs

I wanted one more feature to make the project stand out. Claude Code suggested four (RSVPs, add to calendar, copy last week, a study plan up to the exam). I picked RSVPs because it follows the same main rule as the rest of the app: everyone sees the answers, but you can only change your own, enforced in the database.
- New table `rsvps` with one answer per member per session. You can read the answers if you're in the session's group. You can only write your own, and only for a session in your own group; otherwise someone could use their member row from one group to answer for a session in another.
- **Dead end:** the first plan was a normal "insert or update" from the browser. That would have failed, because Supabase's version tries to update every column and the database only allows changing the answer. Replaced it with a database function, `set_rsvp(session, answer)`, that finds your member row itself, so the browser never even sends a member id.
- The RLS test checks that you can answer and change your mind, can see other people's answers, but can't change them, and that outsiders can't see or answer anything. I ran it in Supabase and it passed.
- On the session page: "I'm going" and "Can't make it" buttons, and three lists (going, can't make it, no answer yet). Your answer shows straight away and is undone with a message if saving fails. Other people's answers appear live.
- Session cards show how many people are going, and whoever schedules a session is automatically marked as going.
- People who haven't answered but are free according to their grid get a "free by grid" hint, so you know whom to remind.
- At first I couldn't find the feature on the live site, because it's inside a session's page, not on the group page.

## 2026-12-24: Example group for first-time visitors

I wanted someone opening the app for the first time (like the professor) to see it working right away, without creating a group and inviting people first.
- **This goes against a rule in my own spec** ("real data only: no seed or placeholder records"). I decided a demo is worth it and wrote the exception into CLAUDE.md. It's kept small: nothing is put in the database ahead of time, every visitor gets their own private copy when they first open the app, and it's clearly labelled as an example.
- First version: a SQL script I'd run once by hand. That only gave *me* a demo, not every new visitor, so it was dropped.
- The made-up members (first names of people from my class) have **no login**. The database allows a member without a user only if it's marked as an example. No security rules had to change: every rule compares the member's user with the person logged in, and an empty user never matches anyone, so nobody can edit those members.
- `create_example_group()` gets extra database permissions, because normal rules don't allow members without a login. It only ever creates a group owned by the person calling it, and only once: calling it again returns the same group, even from two tabs at the same time.
- The made-up availability is random but realistic (weekday afternoons and evenings, weekend mornings), so the heatmap and suggestions have real overlaps. The example session's RSVPs match each person's grid.
- On the home page: if my groups load fine and I have none, the example group is created and a short explanation appears. If loading fails it doesn't try, because I might have groups after all, and if creating fails there's an error with Try again.
- The visitor is called "Guest", because "You" showed up as "You (you)".
- **AI mistakes:** one test checked the wrong arguments, and while fixing another test a find-and-replace also changed a line inside the test's own helper, so it called itself forever and every test timed out. Claude Code first blamed the browser timer before looking at the helper.
- **My mistake:** I tested in a private window before the code was pushed, so of course there was no example group. After the push it worked.
- I ran the RLS test in Supabase: an example group is made only once per person, its eight members can't be edited, members without a login can't be added directly, and other people can't see your example group. It passed. 97 tests in total.

## 2026-12-24: Don't build on Netlify for documentation-only pushes

- Pushing only the DEVLOG still used up a Netlify build. `netlify.toml` now has an `ignore` command: Netlify skips the build if nothing except `.md` files changed since the last deploy. I checked the command locally: it says "skip" for a DEVLOG-only commit and "build" when code changed.
- This push itself changes `netlify.toml`, so it still builds once.
