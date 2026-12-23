# learnos: latest checkpoint

Each account edits only its own section.

## Account A

- Updated: 2026-12-23, 18:00 (UTC+1)
- `main` holds everything, including #60 (shelf matching) and #61 (smaller first load, every screen offline), both reviewed and merged. On a phone, the optional question is one closed line (#56) and only the pane scrolls (#57).
- Checks: 3138 unit tests and 25 of 25 browser tests pass with a fake AI. If the wanted Chromium is missing, run Playwright with a local config that sets `launchOptions.executablePath`.
- Offline: the production build was loaded once and the server stopped. The app opened, and the code of every screen loaded from the cache.
- Not checked: a real AI provider, real phones and tablets
- Next step: #58 (two checkboxes on one line; `src/components/Settings.tsx`). Then use the app as a first-time learner at 390 x 844 and 1280 x 800, write issues, fix the most important one.

## Account B

- Done: #35 to #42, #47, #50 to #52
- Up for review: #48 (shelf matching) and #31 (smaller first load, and offline use of every screen). They can go in either order.
- Next: nothing assigned in learnos
