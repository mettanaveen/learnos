# Issue 30: matchShelf: find the shelf a near-duplicate field name belongs on

- Application: LearnOS
- Branch: `account-b/issue-30-shelf-match`, from `main` at 81961b1
- Code commit: ea90f4c
- Status: implementation complete, waiting for Account A's review

## Done
- New pure function `matchShelf(proposed, existing)`, not wired in yet (step 2 waits for the stack)
- Matches case, spacing, "&"/"and", simple plurals, and a trailing Basics or Fundamentals
- Drops Engineering or Studies only after words where the meaning stays the same (Robotics Engineering is Robotics; Software Engineering is not Software)
- Returns null when unsure, including when two different shelves match loosely

## Files
- `src/engine/shelfmatch.ts`
- `src/engine/shelfmatch.test.ts`

## Checks
- 91 tests, with every pair checked in both directions.
- Passed: both type checks, lint (0 errors), build, and all 2764 unit tests.
- Not run on this branch: browser tests.

## Known limits
- Fields not on the short safe list get their own shelf; add the word to `SUFFIX` in `shelfmatch.ts` to change that.
- Plural and suffix rules are English only.
- For step 2: replace the inline lookup in `src/App.tsx` (line 463 on `main`), pass the existing shelf names, and use the proposed name when it returns null.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
