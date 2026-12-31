# learnos: latest checkpoint

Each account edits only its own section.

## Account A

**Stop state, 31 December 2026 (owner asked to stop by 21:00 Berlin).** Everything reviewed is merged, up to #141. Only #126 (study packs) is open: stopped after failed reviews, do not continue without the owner. `words.pw.ts:37` can time out under load (next lesson took up to 8.7 s; the wait is 5 s).


- Updated: 2026-12-31
- **Account B is gone.** Account A owns every issue, branch and pull request now, also those named `account-b/...`.
- **The owner's rule: after a miss, hints and never the answer.** See "Product decisions to keep" in `MEMORY.md`, and add every new screen with questions to `src/components/hints.test.tsx`.
- Open, not merged, each waits for a review: #126 (#92; tags are now found by htmlparser2, maths kept exactly), #137 (flaky `rightanswer.pw.ts`), #139 (#138, plan item 11; the second part, a number or text answer for a mastered step, is left out: it touches more than three files), and the pull request with `e2e/browser/keep.pw.ts` (#95: lost connection, two tabs, note, exam date, archive, delete; this handover is in it).
- Next step: check CI, review and merge these. Then the rest of #95 (later steps of a topic, reviews on later days, 200% text, keyboard only).
- #108: the contradiction check is left; how good the second look is must be measured with a key (#111) before anybody is told to use it.
- Not checked: a real AI provider, real phones and tablets, Safari.
- Only the owner can do: read the marks in `scripts/reference/answers.json`, then the real run (#111, needs a key), and the decision in #76.
- Browser tests without the wanted Chromium: a local Playwright config that sets `launchOptions.executablePath`. A large `/tmp/learnos-pw-keys.json` makes them slow: delete it.
- PR #141 (#95: later steps and days, 200% text, keyboard only) waits for a review. The browser set ran 101 of 102: `words.pw.ts:37` ("Skip to next topic") failed twice while the machine was busy, then passed 8 of 8 alone. Cause not found.

## Account B

- No longer available since 29 December 2026. Nothing is assigned to it.
