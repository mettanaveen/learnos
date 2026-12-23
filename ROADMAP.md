# learnos: what is left

Issues are the live list. This file gives the order and the reasons.

## 1. Land the finished work (#24)

`main` <- `checks-v1` (PR #11) <- `claude/practical-cerf-iu0dwp`. Bug fixes for the stack go into `claude/practical-cerf-iu0dwp` first.

## 2. Fix what the review found

- Account A: #18, #19, #22, #23 (PR open), #20 (needs Groq's behaviour confirmed)
- Account B: #13 and #14 first, then #12, #15, #16, #17, #21
- Account B: finish the review of saved data, sealed answers and navigation (#27)

## 3. Safer to change

- CI runs lint and browser tests (#28, Account B)
- Real HTML parser in the web reader (#29, Account B)

## 4. Better to use

- Compare with another course from a file (#25, Account A, PR open)
- Similar field names share a shelf (#30, Account B; wiring it in waits for step 1)
- Smaller first load (#31, waits for step 1)

## Not verified by anyone yet

- Real AI providers on the newest branch. All automated tests use a fake.
- Phones and tablets as real devices. Tests use browser emulation.
- Google Drive sync with a real account.
