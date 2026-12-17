# QA and release plan

## Automated results (this branch, run in a Linux container, 2026-12-16)

| Suite | Result |
|---|---|
| Mobile `tsc --noEmit` | pass |
| Mobile `expo lint` | 0 errors (2 pre-existing warnings) |
| Mobile Jest (full) | 256 suites, 2281 tests passed |
| App Experience Jest (contract, stores, launch) | pass |
| Native actions plugin check (`node --test`) | 3/3 pass |
| Web `npm run typecheck` | pass |
| Web ESLint (changed files) | pass |
| Web Deno `web/lib` | 1369 passed, 0 failed |
| Web `next build` (dummy env values) | pass; `/pay` built as a dynamic route |
| Migration harness | run on **PostgreSQL 16** (17 unavailable here, version check patched in a scratch copy only): 1954 passed, 0 failed, including 14 App Experience checks |

Browser e2e: `web/e2e/app-experience.spec.ts` (Playwright project
`app-experience`, its own server with the flag on, run by CI's e2e job)
automates the web side of rows 2, 3, 11, 13, 14 and 17 (on the Settings card), plus Undo and an axe WCAG 2.2 AA scan of
settings and `/pay`. It could not be run in this container (the local
Supabase images could not be downloaded); see CI for the result.

Not run: device/simulator testing, VoiceOver/TalkBack,
performance profiling on low-end Android, PG17.

## Manual test matrix (to execute before enabling)

| # | Scenario | Expected |
|---|---|---|
| 1 | Flag off | No settings section, no cards, `/pay` tab shows Pay center only if Pay on; everyone opens Home |
| 2 | Classic, cold start | Home |
| 3 | Express, cold start | Pay center after unlock |
| 4 | Express, warm resume mid-form | Same form, no jump |
| 5 | Express, notification tap (cold) | Notification target, not Pay |
| 6 | Express, shortcut "Open dashboard" | Home |
| 7 | Express, deep link to a transaction | Transaction |
| 8 | Express, Pay disabled server-side | Home + no crash; settings shows fallback text |
| 9 | Express, offline cold start | Cached choice applies; no infinite spinner |
| 10 | Switch account on one phone | Second person's choice used |
| 11 | Device override vs account | Device wins on that device only |
| 12 | Change on web, open mobile | Mobile picks it up on next launch |
| 13 | Web Express, bookmark /reports | /reports |
| 14 | Web Express, second tab to / | Home (once per browser session) |
| 15 | Web sign out → sign in | Pay center again |
| 16 | Announcement: Maybe later | Hidden; returns after 3 days, max 2 shows |
| 17 | Announcement: ✕ or Explore | Never again (this version) |
| 18 | Privacy mode on | Recent amounts masked |
| 19 | Screen reader on settings | Radios announced with state; confirmation announced |
| 20 | Large text | Layouts wrap, nothing clipped |
| 21 | Pay suggestion: first open of Pay on Classic | Pop-up with the recorded clip (web) or the drawn animation (phone) in front of Pay; the receiver box, amount and keypad stay visible behind a light dim and are usable again once it is closed |
| 22 | Pay suggestion: Close, then open Pay again the same week | Not shown |
| 23 | Pay suggestion: a week later (within the month) | Shown again; after 30 days from the first showing, never |
| 24 | Pay suggestion: No thanks | Never again on any device; Home/Settings cards gone too |
| 25 | Pay suggestion: Try it, then Switch back | Express saved, then Classic restored; never suggested again |
| 26 | Pay suggestion with Reduce Motion on | Still side-by-side picture, no movement |
| 27 | Express, keypad Pay, account with a reported balance | Small line above the receiver box: "Balance RWF … · <time>"; changes with the paying account |
| 28 | Express, account with an estimated / out-of-date / no balance | "Balance about … · estimated" / "Last known balance … · <time>" / "Balance: not known yet" |
| 29 | Classic, keypad Pay | No balance line |
| 30 | Express with "Hide balances" or full privacy on | "Balance hidden", no amount on screen or in VoiceOver |

## Platform capability matrix

| Capability | iOS app | Web | Android |
|---|---|---|---|
| Choose experience | yes | yes | n/a* |
| Express on launch | yes | yes (once/browser session) | n/a* |
| Favourite services | yes (device) | no (deferred) | n/a* |
| App Shortcuts / Siri | "Open dashboard" intent added; shortcuts list unchanged (behind `iosAppIntents` build switch) | n/a | n/a* |
| Widgets | not built | n/a | not built |

\* `android/` is the separate SMS companion, not the main app. The Expo app
would run on Android, but no Android release exists; nothing Android-specific
was built or tested.

## Release sequence: available to everyone

App Experience is a personal setting, so it is released to everyone at once.
Each person decides: Classic stays the default, nobody's start screen changes
unless they choose Express, and they can switch back to Classic at any time.

1. Done: merged in #458 (PG17 migration tests and browser e2e green in CI).
2. Confirm migration `20270309000000` was applied by `deploy-supabase.yml`
   after the merge.
3. In the web app's Vercel project, Production: set
   `APP_EXPERIENCE_ENABLED=true`, leave `APP_EXPERIENCE_WORKSPACE_ALLOWLIST`
   **unset**, then redeploy. Everyone sees Settings → Appearance → App
   Experience on the web, and the once-per-session Express launch works on
   the web.
4. Ship an iOS build from `main` (TestFlight, then App Store; needs its own
   approval). The installed app shows the option only once a person has a
   build that contains this code; older builds ignore the flag.
5. Watch support tickets about "app opens to payments" and Pay errors.

The allowlist stays available but is not part of this plan. Use it only to
limit the option to named workspaces, for example to pull back to a small
group while investigating a problem. While it is set, the web never opens on
Pay automatically; only the app does.

## Rollback

- Instant: unset `APP_EXPERIENCE_ENABLED` → everyone Classic, UI hidden,
  saved choices retained.
- Code: revert the branch; mobile old builds ignore the new config field.
- Data (only if required): drop the column/table/function (see 03). Not
  needed for a behavioural rollback.
