# learnos: what is left

Issues are the live list. This file gives the order and the reasons.

## 1. Land the finished work (#24)

`main` <- `checks-v1` (PR #11) <- `claude/practical-cerf-iu0dwp`. Bug fixes for the stack go into `claude/practical-cerf-iu0dwp` first.

## 2. Finish the review

- Fixed and merged into the stack: #12 to #17 and #21
- PR open, waiting for Account B's review: #18, #19, #22, #23 (PR #44)
- Account B: review saved data, sealed answers and navigation (#27)
- Account A: #20, once Groq's behaviour is confirmed

## 3. Safer to change

- Done: CI runs lint and browser tests (#28)
- Real HTML parser in the web reader (#29, Account B)

## 4. Better to use

- Compare with another course from a file (#25, Account A, PR #45 waiting for review)
- Similar field names share a shelf: the function is on `main` (#30); calling it (#47) waits for step 1
- Smaller first load (#31, waits for step 1)

## Not verified by anyone yet

- Real AI providers on the newest branch. All automated tests use a fake.
- Phones and tablets as real devices. Tests use browser emulation.
- Google Drive sync with a real account.
