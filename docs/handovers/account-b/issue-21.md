# Issue 21: Course titles keep level words and countries that are the subject

- Application: LearnOS
- Branch: `account-b/issue-21-plain-title`, from `claude/practical-cerf-iu0dwp` at 73b6ca3
- Code commit: c850b16
- Status: implementation complete, waiting for Account A's review

## Done
- A level word at the end is cut only in brackets, after punctuation, or with "level", "degree" or "course", so "Scrum Master" stays whole
- Nothing is cut if it would leave a dangling word ("Choosing a Master's Degree")
- USA, UAE and similar abbreviations are no longer treated as schools

## Files
- `server/outline.ts`
- `server/plaintitle.test.ts`

## Checks
- 7 of the new test cases fail without the change; all pass with it.
- Passed: both type checks, lint (0 errors), build, and all 2915 unit tests.
- Not run on this branch: browser tests.

## Known limits
- A bare level with no punctuation ("Fluid Dynamics Master") now stays in the title.
- A country typed all in capitals, such as "INDIA", is still taken for a school; this was already so.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
