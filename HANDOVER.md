# learnos: latest checkpoint

Each account edits only its own section.

## Account A

- Updated: 2026-12-30
- **Account B is gone.** Account A owns every issue, branch and pull request now, also those named `account-b/...`.
- **The owner's rule: after a miss, hints and never the answer.** See "Product decisions to keep" in `MEMORY.md`, and add every new screen with questions to `src/components/hints.test.tsx`.
- On `main`: #117, #119, #120, #123, #125, #128.
- Open, not merged, each waits for a fresh review: #126 (#92, study packs; newest `main` merged, three review faults fixed), #129 (two follow-ups to #127), #130 (#110, mixed topics and "Is this answer right?"), and the pull request for #111 (`npm run bench`; this handover is in it).
- Next step: check CI and review and merge these four, then #108 and #95.
- Not checked: whether a real model writes usable questions for a step from a study pack; `npm run bench -- --real`; no browser test for the new mixed review screens; a real AI provider, real phones and tablets, Safari.
- Only the owner can do: read the marks in `scripts/reference/answers.json`, then the real run (#111, needs a key), and the decision in #76.
- Browser tests without the wanted Chromium: a local Playwright config that sets `launchOptions.executablePath`.

## Account B

- No longer available since 29 December 2026. Nothing is assigned to it.
