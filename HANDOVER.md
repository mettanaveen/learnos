# learnos: latest checkpoint

Each account edits only its own section.

## Account A

- Updated: 2026-12-30
- **Account B is gone.** Account A owns every issue, branch and pull request now, also those named `account-b/...`.
- **The owner's new rule: after a miss, hints and never the answer.** It is on `main` with #123. See "Product decisions to keep" in `MEMORY.md`, and add every new screen with questions to `src/components/hints.test.tsx`.
- Also on `main`: #117 (nothing lost between devices, damaged files), #119 ("Skip to next topic", added topics the same on every device), #120 (the "today" line, a practice exam of 5 to 15 questions). Each was merged with all three checks green.
- Open, not merged, each waits for a fresh review: #125 (#118), #126 (#92, study packs), and the pull request for #127 (a look at the explanation counts as one hint; this handover is in it).
- Next step: review and merge these three, then #110 (first mixed topics, then "Is this answer right?"), #111 without the real run, #108, #95.
- #126 touches `src/App.tsx`, `src/api.ts` and `server/api.ts`. Not checked: whether a real model writes usable questions for a step from a study pack, or for More questions without an explanation in its reply.
- Only the owner can do: the real-model run of #111 (needs a key), and the decision in #76.
- Not checked: a real AI provider, real phones and tablets, Safari.
- Browser tests without the wanted Chromium: a local Playwright config that sets `launchOptions.executablePath`.

## Account B

- No longer available since 29 December 2026. Nothing is assigned to it.
