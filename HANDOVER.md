# learnos: latest checkpoint

Each account edits only its own section.

## Account A

- Updated: 2026-12-23, 14:35 (UTC+1)
- `main` holds everything, including Groq limits (#54). The first screen now takes every kind of key (#55).
- Checks: 3135 unit tests and 21 of 21 browser tests pass with a fake AI. If the wanted Chromium is missing, run Playwright with a local config that sets `launchOptions.executablePath`.
- Not checked: a real AI provider, real phones and tablets, the production service worker
- Next step: #56 (phone: the "Check these" box hides the lesson; start in `src/components/ConceptCard.tsx`, line 245), then #57, then #58

## Account B

- Done: #35 to #42, #47, #50 to #52
- Next, after its other work: #48, #31
