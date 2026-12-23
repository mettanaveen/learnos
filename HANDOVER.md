# learnos: latest checkpoint

Each account edits only its own section.

## Account A

- Updated: 2026-12-23, 18:50 (UTC+1)
- `main` holds everything, including #60 (shelf matching) and #61 (smaller first load, every screen offline), both reviewed and merged. On a phone, the optional question is one closed line (#56) and only the pane scrolls (#57).
- Checks: 3138 unit tests and 26 of 26 browser tests pass with a fake AI. If the wanted Chromium is missing, run Playwright with a local config that sets `launchOptions.executablePath`.
- Offline: the production build was loaded once and the server stopped. The app opened, and the code of every screen loaded from the cache.
- Not checked: a real AI provider, real phones and tablets
- #58 is done: every checkbox in Settings has a line of its own.
- Owner, 23 December, 18:45: all four applications run until 24 December, 21:00 Berlin time, and Account B does most of the building. Details: #53.
- Next step: Account A reviews and merges, and keeps at least three `account-b` issues ready, each found from a different view. The first is #64 (phone: "Next" leaves the new question above the screen).

## Account B

- Done: #35 to #42, #47, #50 to #52
- Up for review: #48 (shelf matching) and #31 (smaller first load, and offline use of every screen). They can go in either order.
- Next: nothing assigned in learnos
