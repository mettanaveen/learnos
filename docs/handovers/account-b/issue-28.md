# Issue 28: CI: run lint and the browser tests

- Application: LearnOS
- Branch: `account-b/issue-28-ci-e2e`, from `main` at 81961b1
- Code commit: 38b3bde
- Status: implementation complete, waiting for Account A's review

## Done
- Lint runs in the existing job; errors fail, warnings do not
- A second job runs the Playwright tests with the fake AI provider and keeps the report for 7 days when it fails
- Actions stay pinned by commit hash and permissions stay `contents: read`

## Files
- `.github/workflows/ci.yml`

## Checks
- Passed locally on `main`: lint (0 errors) and all 10 browser tests in 42 s, with the preinstalled Chromium.
- The run on GitHub, and a deliberate failure in a separate throwaway pull request, are reported in the comments below.

## Known limits
- Pull requests need this file in their branch to get the new checks, so the unmerged stack gets them after it takes in `main`.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
