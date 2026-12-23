# Issue 29: Web reader: read pages through a parsed HTML tree

- Application: LearnOS
- Branch: `account-b/issue-29-html-parser`, from `main` at 81961b1
- Code commit: fab818d
- Status: implementation complete, waiting for Account A's review

## Done
- `mainText` uses parse5 instead of regular expressions; exports, return shapes and callers are unchanged
- Newly dropped: text hidden by a simple `<style>` rule (tag, `.class`, `#id`), unclosed scripts and templates, closed dialogs, and content browsers never draw
- Newly kept: text such as `5 < 6 and 7 > 3`, and text after an unclosed hidden paragraph
- Address checks, redirect limits, robots.txt, the allowlist and size limits are untouched

## Files
- `server/agents/webreader.ts`
- `server/agents/webreader.test.ts`
- `package.json`
- `package-lock.json`

## Checks
- 36 new tests; all existing web reader tests pass unchanged.
- A 2 MB page is read in under 0.2 s; the slowest of about 60 hostile pages took about 0.35 s.
- `npm audit`: 0 vulnerabilities.
- Passed: both type checks, lint (0 errors), build, and all 2709 unit tests.
- Not run on this branch: browser tests.

## Known limits
- External stylesheets, scripts and layout are not read. Neither are compound or nested `<style>` selectors, so with `.tab{display:none} .tab.active{display:block}` the active tab is dropped.
- **Please decide:** an element with `hidden` in the middle of its class list (`class="a hidden b"`) was dropped before, by accident. It is now dropped only if the page's own `<style>` hides it.
- The 500,000-character reading limit is unchanged, so later text is still not read.
- parse5 (MIT, plus entities, BSD-2-Clause) runs on the server and is not in `dist`, so `THIRD-PARTY-NOTICES.md` is unchanged. That file also lists express, so you may want a row for it.
- Tested with made-up pages only; no real website was read.

## To continue
Nothing is left to implement. If the base branch moves, merge it in and run the checks again.
