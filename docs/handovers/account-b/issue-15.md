# Issue 15: A calculation that comes to zero is exactly zero

- Application: LearnOS
- Branch: `account-b/issue-15-calc-zero`, from `claude/practical-cerf-iu0dwp` at 73b6ca3
- Code commit: ce45227
- Status: implementation complete, waiting for Account A's review

## Done
- `sin(pi)`, `50*2*cosd(90)` and `0.3-0.1-0.2` now give 0, so typing 0 is right
- Only results no bigger than their own rounding error change; `1.6e-19` and `sin(1e-16)` stay as they are
- Dividing by such a result is now an error instead of a huge number

## Files
- `src/engine/calc.ts`
- `src/engine/calc.zero.test.ts`

## Checks
- 11 of the 19 new test cases fail without the change; all pass with it. The other 8 check that real small numbers are unchanged.
- Passed: both type checks, lint (0 errors), build, and all 2922 unit tests.
- Not run on this branch: browser tests.

## Known limits
- Questions already sealed with a tiny number as their key keep it until the lesson is rebuilt.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
