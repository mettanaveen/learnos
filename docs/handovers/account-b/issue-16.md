# Issue 16: "Did it stick?" moves on from a retired question

- Application: LearnOS
- Branch: `account-b/issue-16-stick-retired`, from `claude/practical-cerf-iu0dwp` at 73b6ca3
- Code commit: cc3e5f5
- Status: implementation complete, waiting for Account A's review

## Done
- Questions the server retired are remembered for the round, so the next saved one is shown, then a new one is written
- The AI is still told not to repeat the retired questions

## Files
- `src/components/Stick.tsx`
- `src/components/Stick.test.tsx`

## Checks
- 1 new test fails without the change and passes with it.
- Passed: both type checks, lint (0 errors), build, and all 2904 unit tests.
- Not run on this branch: browser tests.

## Known limits
- The memory lasts for the round only. In a later round the question is tried once more, then passed over.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
