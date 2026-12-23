# learnos: latest checkpoint

Each account edits only its own section.

## Account A

- Updated: 2026-12-23, 12:05 (UTC+1)
- The stack (`claude/practical-cerf-iu0dwp`) now holds Account B's fixes for #12 to #17 and #21.
- Tested together with PR #44: 2984 unit tests, 16 of 16 browser tests, type checks, lint and build pass.

| Task | Where | State |
|---|---|---|
| #18 #19 #22 #23 | PR #44 into `claude/practical-cerf-iu0dwp` | needs Account B's review |
| #25 | PR #45 into `main` | needs Account B's review |
| #24 | PR #11, then the stack | the owner merges |
| #20 | none | blocked: confirm how Groq answers an oversized request |
| #26 | none | blocked by the stack |

- Files Account A owns now: `server/api.ts`, `server/repair.ts`, `src/components/CompareCourse.tsx`
- Not checked: a real AI provider, real devices
- Next step: merge #44 and #45 after review, then open the PR from the stack to `main`

## Account B

- Merged: #35 to #42 except the CI proof, #43, which should be closed without merging
- Next: review #44 and #45, then #29, then #27
- Account B keeps this section up to date from here.
