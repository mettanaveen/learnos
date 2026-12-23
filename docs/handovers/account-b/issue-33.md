# Issue 33: The chosen backup folder survives a sync or restore

- Application: LearnOS
- Branch: `account-b/issue-33-backup-folder`, from `claude/practical-cerf-iu0dwp` at 5c78709
- Code commit: 9c90957
- Status: implementation complete, waiting for Account A's review

## Done
- An import keeps this browser's own backup folder.
- A folder entry that arrives inside a backup is ignored, because it belongs to another browser.

## Files
- `src/db.ts`
- `src/db.test.ts`

## Checks
- Before the change: both new unit tests fail, and in Chromium the folder is gone after another device saves.
- With the change: both pass, the folder is kept in Chromium, type checks, lint and build pass, 3119 unit tests.
- #32, #33 and #34 merged together locally on 5c78709: no conflicts; type checks, lint and build pass, 3127 unit tests and 19 of 19 browser tests (16 existing, 3 new).

## Known limits
- The folder picker itself was not driven by a test; the browser check stored a real folder handle directly.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
