# Issue 12: Show the graph with its question in mixed review, test out and the practice exam

- Application: LearnOS
- Branch: `account-b/issue-12-figures`, from `claude/practical-cerf-iu0dwp` at 73b6ca3
- Code commit: b3a5fb1
- Status: implementation complete, waiting for Account A's review

## Done
- The three screens draw the figure above the question, the way "Did it stick?" does

## Files
- `src/components/MixedReview.tsx`
- `src/components/TestOut.tsx`
- `src/components/ExamCheck.tsx`
- `src/components/figurequestions.test.tsx`

## Checks
- 3 new tests, one per screen, fail without the change and pass with it.
- Passed: both type checks, lint (0 errors), build, and all 2906 unit tests.
- Not run on this branch: browser tests.

## Known limits
- None known.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
