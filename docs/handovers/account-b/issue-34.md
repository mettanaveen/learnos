# Issue 34: The Install button appears when the browser offered it before Settings was opened

- Application: LearnOS
- Branch: `account-b/issue-34-install-button`, from `claude/practical-cerf-iu0dwp` at 5c78709
- Code commit: 3f2b581
- Status: implementation complete, waiting for Account A's review

## Done
- The browser's install offer is caught at startup and kept until Settings needs it.
- The offer is dropped once it is used or the app is installed.

## Files
- `src/pwa.ts`
- `src/main.tsx`
- `src/components/InstallApp.tsx`
- `src/components/InstallApp.test.tsx`

## Checks
- Before the change, an offer made before Settings opened was lost (reproduced in #34).
- With the change: 3 new tests pass, the button works in Chromium after an early offer, type checks, lint and build pass, 3120 unit tests.
- #32, #33 and #34 merged together locally on 5c78709: no conflicts; type checks, lint and build pass, 3127 unit tests and 19 of 19 browser tests (16 existing, 3 new).

## Known limits
- Because the offer is now caught at startup, Chrome on Android may no longer show its own install banner; the button in Settings takes its place.
- Checked with a simulated offer in Chromium, not with Chrome's real one or on a real phone.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
