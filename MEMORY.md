# learnos: decisions and knowledge

Everything here comes from the code, the Git history or measured runs. Add the source when you add a line.

## How it fits together

| Part | Where |
|---|---|
| Server start, security headers, static files | `server/main.ts` |
| All API handlers and AI provider calls | `server/api.ts` |
| Prompts | `server/prompts.ts` |
| Taking answers out before a lesson reaches the browser | `server/seal.ts`, `server/sealmore.ts` |
| One targeted fix of a faulty lesson | `server/repair.ts` |
| Finding and grading open sources | `server/find/`, `server/sources.ts`, `server/agents/` |
| Learning rules: grading, units, review timing | `src/engine/` |
| Browser database, backup, sync | `src/db.ts`, `src/localdata.ts`, `src/merge.ts` |
| Screens | `src/App.tsx`, `src/components/` |
| Install and update (Windows, macOS, Linux) | `get-learnos-windows.bat`, `get-learnos.sh`, `scripts/update.mjs` |
| Fake AI for tests | `server/fakeai.ts` |

## Product decisions to keep

- The learner tries before being told. Answers are checked on the server and are not sent with the question.
- No streaks, points, posts or tracking. No emoji in the interface.
- A learner moves on at about 75% right (`PASS_RATE` in `src/engine/suggestNext.ts`).
- **After a miss: hints, never the answer** (owner, 30 December 2026). The answer and why appear only after a right one, in lessons, reviews, the practice exam and formula cards. Each miss opens one more hint, three at most, and going on is always possible, without credit. The server holds the rule (`gradeSealed`), and `src/components/hints.test.tsx` checks the screens. It goes against benchmark step 2, which showed the answer after two misses.
- Teaching is never shortened to hide an answer. A question that gives itself away is dropped instead. One exception, from the rule above: a new explanation after a miss leaves out the sentences that state the answer to the missed question.
- Keys and learning data stay on the learner's computer. Topics and written answers do go to the AI provider the learner chose, and the app says so.
- Calculated answers have a 1% margin. Years and counts must be exact. A comma followed by three digits is a thousands separator.
- English only. MIT licence.

## Decided against

- Planning, QA, deploy and release documents in this repo: removed on 12 and 13 December 2026. `.gitignore` lists private planning notes that must stay out. These four coordination files are the exception, added at the owner's request on 23 December 2026.
- Dependabot and the dev-only QA scripts: removed on 13 December 2026.
- Source labels on every paragraph: removed. Sources live in the Sources panel.
- `docs/DEPLOY.md` and `deploy/`: removed. Do not restore them.

## Learned the hard way

- `sealConcept` changes the object it is given. Pass it a copy if you need the original afterwards (#18).
- Several bugs exist on `main` and in the unmerged stack. Fix them once, in the stack.
- A new private file or folder in the program folder must be in `isKept` in `scripts/update.mjs`, or an update could replace it (#91).
- Batch files need Windows line ends (`.gitattributes`). `server/main.ts` answers 127.0.0.1 with a redirect to localhost, so local checks must ask for `localhost` (#91).
