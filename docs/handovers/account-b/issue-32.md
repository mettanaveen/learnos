# Issue 32: Practice exam results and "Working toward" survive a sync from another device

- Application: LearnOS
- Branch: `account-b/issue-32-sync-exam`, from `claude/practical-cerf-iu0dwp` at 5c78709
- Code commit: 5c262f8
- Status: implementation complete, waiting for Account A's review

## Done
- Both are now stored in the database (`exam:<courseId>` and `aim`), so a change is saved to the computer by itself, like other progress.
- Results from two devices are combined. Results cleared on one device do not come back from the other.
- For "Working toward", the newer text wins. "This device wins" for settings is unchanged.
- Results and text saved by the earlier version are moved over at startup, before the first sync can replace them, and also after restoring an older backup.
- Deleting a course deletes its exam results, on every device.
- The exam panel no longer says results stay on this device.

## Files
- `src/db.ts`
- `src/localdata.ts`
- `src/merge.ts`
- `src/engine/examEvidence.ts`
- `src/components/ExamCheck.tsx`
- `src/components/You.tsx`
- `src/components/learning.test.tsx`
- `src/merge.exam.test.ts`
- `e2e/browser/sync.pw.ts`

## Checks
- Before the change, the two-device browser tests failed: nothing was saved, and results left by the earlier version were lost.
- With the change: type checks, lint and build pass, 3122 unit tests, and the 3 new browser tests pass 4 times in a row.
- #32, #33 and #34 merged together locally on 5c78709: no conflicts; type checks, lint and build pass, 3127 unit tests and 19 of 19 browser tests (16 existing, 3 new).

## Known limits
- After finishing an exam, the page may reload if another device saved in the meantime, as it already does after a lesson answer. The result is then under "Past results".
- The learner's name is still a setting in `localStorage`, so a change to the name alone is not saved until something else changes. Not touched here.
- Not checked: two real devices, Google Drive sync.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
