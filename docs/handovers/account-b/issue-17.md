# Issue 17: Number drills read the unit the learner types

- Application: LearnOS
- Branch: `account-b/issue-17-drill-unit`, from `claude/practical-cerf-iu0dwp` at 73b6ca3
- Code commit: 327d4d1
- Status: implementation complete, waiting for Account A's review

## Done
- `5 km` is right for 5000 m; `5000 km` and `5000 s` are wrong
- Text that is not a number, or a unit the app cannot read, is asked again and never counted

## Files
- `src/components/NumericDrill.tsx`
- `src/components/NumericDrill.test.tsx`

## Checks
- 5 of the 7 new test cases fail without the change; all pass with it.
- Passed: both type checks, lint (0 errors), build, and all 2910 unit tests.
- Not run on this branch: browser tests.

## Known limits
- `m s⁻²` and similar spellings are read in drills once the pull request for #13 and #14 is merged too. The two change different files.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
