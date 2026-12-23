# Issue 13-14: Read commas, minus signs and unit powers in typed numbers correctly

- Application: LearnOS
- Branch: `account-b/issue-13-14-number-units`, from `claude/practical-cerf-iu0dwp` at 73b6ca3
- Code commit: 246802d
- Status: implementation complete, waiting for Account A's review

## Done
- Commas are dropped only in a well-formed group (`1,000,000` or `1,00,000`), so `0,125` is 0.125 and `1234,567` is 1234.567
- A minus sign before a currency sign counts: `-$5` is -5
- Units accept `m s⁻²`, `kg m⁻³`, "squared" and "cubed", and the Greek letter μ as well as the micro sign

## Files
- `src/engine/grade.ts`
- `src/engine/units.ts`
- `src/engine/grade.units.test.ts`

## Checks
- 24 of the new test cases fail without the change and pass with it.
- Passed: both type checks, lint (0 errors), build, and all 2936 unit tests.
- Not run on this branch: browser tests.

## Known limits
- `1,234` is still read as 1234, on purpose. A learner who means 1.234 must type a point.
- `1,000,5` is now unreadable and asked again; before, it was read as 1000.5.
- "Square metres" (the word before the unit) is still not read; the app asks for the unit again.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
