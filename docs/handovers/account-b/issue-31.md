# Issue 31: smaller first load

- Branch: `account-b/issue-31-split-bundle`, from `main` at 74f4736
- Done: the lesson page and the privacy text load on their own (`src/lazyNow.ts`, `src/App.tsx`); React and Dexie are in a `vendor` file; the service worker stores every script and style.
- Decision: the lesson page is fetched right after the first screen, and at once when a course is open. `lazyNow` renders it without a fallback when it is already here.
- Found on the way: the offline list was cut to the first screen when the build passed 3 MB. Settings, You and lessons did not open offline after one visit. The limit is gone; the .ttf and .woff copies of the fonts are left out instead.
- How offline was checked: production server, one visit to Home and a course, server stopped, reload, then Settings, You, a lesson and the privacy page.
- Not checked: real phones, a slow network
- If more has to go: `AddLine` pulls in `docoutline` and `docread` (about 18 kB), needed only when a file is added.
