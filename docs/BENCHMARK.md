# A benchmark for learning apps, and how learnos does on it

Written 23 and 24 December 2026, from `main` at f67d801.

This page has 45 checks for a learning app. Any product can be measured with them. learnos is measured here first, with an honest score.

**learnos today: 17 yes, 19 partly, 9 no.**

How to read it:

- **yes**: the code does it, and a test or a clear rule shows it. **partly**: it does some of it. **no**: it does not.
- The scores come from reading the code, running its learning rules on simulated learners, and loading 20 damaged files into the real app in a browser with a fake AI. No real AI provider, real phone or real class was used.
- "Why" gives a source, or says "our judgement".
- "Others" says only what a page we opened shows. "Not checked" does not mean that a product lacks it.
- **(summary)** after a source means that we read its abstract or a news summary, not the whole paper. See [Sources](#sources).

## The scorecard

### First start

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 1 | A new visitor can try one question before an account or a key | Our judgement | **no**: a key comes first (`src/components/Setup.tsx`). Planned: #76 | Not checked |
| 2 | It finds out what the learner already knows | Our judgement: it saves time | **partly**: a 3-question check for a topic, not for the whole course (`src/components/TestOut.tsx`) | ChatGPT study mode asks about the learner's level [A7]. ALEKS and Math Academy start with a test of the whole course [A1] [A2] |
| 3 | The plan follows the learner's own syllabus | Our judgement | **yes**: `server/syllabus.ts`, `src/engine/syllabusmap.ts`. The large button is weaker: #93 | NotebookLM makes quizzes from the learner's own files [A6] |
| 4 | An installed copy can be updated the way the guide says | Our judgement | **no**: #91 (`get-learnos-windows.bat`) | Not checked |

### Correct content

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 5 | Every calculated answer is worked out again by code | An AI tutor did well in a trial where people had given it the worked solutions [R1] | **partly**: yes when the AI also sends its calculation. A number without one is accepted (`checkCalc` in `server/sealmore.ts`) | Not checked |
| 6 | Every other answer key is checked by a second solver | A wrong key teaches a wrong idea | **no**: only its form and its words are checked (`server/seal.ts`) | Not checked |
| 7 | A lesson is checked for sentences that contradict each other | Our judgement | **no**: `server/completeness.ts` looks for missing parts, not for contradictions | Not checked |
| 8 | Teaching is linked to real sources, and the link is checked | Our judgement | **yes**: `server/citeseal.ts`, `src/engine/cites.ts`. Parts without a source stay possible | Not checked |
| 9 | A learner can report a mistake, and it changes something | Our judgement | **partly**: the report is saved on the device. The lesson can be rebuilt, but a wrong mark stays (`src/reports.ts`) | Not checked |

### Teaching

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 10 | The learner tries before the answer is shown | Students with an open chatbot did worse later, when it was gone. Students with a hint-giving tutor did not [R2] (summary) | **yes**: first a guess, then sealed answers (`ConceptCard.tsx`, `server/seal.ts`) | ChatGPT study mode leads with questions and hints, but can be switched off at any time [A7] |
| 11 | No question uses a word that was not taught | Our judgement | **partly**: checked, but it also drops good questions: #97 (`src/engine/vocab.ts`) | Not checked |
| 12 | New methods come with a full worked example | In mathematics, worked examples help by about g = 0.48 [R3] (summary) | **yes**: missing ones are found and asked for (`rungDefects` in `server/sealmore.ts`) | Not checked |
| 13 | Help is taken away step by step | Our judgement: it links the example to working alone | **partly**: only the short formula example fades, not the main worked solutions (`src/engine/fade.ts`) | Not checked |
| 14 | A second explanation really uses a different method | Our judgement | **yes**: used methods are kept and avoided (`src/engine/methods.ts`, `teachlog.ts`) | Not checked |
| 15 | Long text comes in small parts with something to do between them | Our judgement | **partly**: parts have headings, but one step is one long page before the first question. Length is never measured | Not checked |

### Practice

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 16 | The learner answers questions instead of only reading | Quizzes help in real classes, g = 0.50 over 222 studies [R4] (summary) | **yes**: every step has questions | All products on this page ask questions |
| 17 | Some answers must be written, not chosen | Recall helps more than recognising [R5] (summary) | **yes**: text and number questions (`src/types.ts`) | Not checked |
| 18 | Moving on needs proof, not only finishing the page | Our judgement | **yes**: 75% of the last answers and 3 different right ones (`src/engine/depth.ts`). "Skip to next topic" stays possible | Khan Academy has levels from practice results [A3]. Math Academy asks for the earlier topics first [A2] |
| 19 | Topics are mixed in practice | Helps by g = 0.42, and by 0.34 in mathematics. It helps most when topics look alike [R6] (summary) | **partly**: mixed review joins topics that are due. It never picks look-alikes on purpose (`mixedReview` in `src/engine/review.ts`) | Math Academy mixes skills [A2]. Khan Academy uses mixed tests for its top level [A3] |
| 20 | New practice is not the old question with new numbers | Our judgement | **yes**: a word check and a meaning check (`src/engine/drillown.ts`, `SAMEQ_SYSTEM`) | Not checked |

### Memory over weeks

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 21 | Old topics come back by themselves, days and weeks later | Spaced practice is one of two methods with the best rating in a large review [R7] (summary) | **yes**: `dueQueue`, "One question from last time", "Did it stick?" | Anki [A8], Math Academy [A2]. OpenAI says that following progress across chats is only planned for study mode [A7] |
| 22 | The gaps grow at a sensible speed | The best gap grows with the time until the test, but it is a small part of that time [R8] (summary) | **no**: after three right answers in a row, the next review is 280 days away. See [Review timing](#review-timing) | Anki's FSRS predicts better than its older method for 99.6% of users [A4] |
| 23 | A forgotten topic loses its "understood" mark | Our judgement | **yes**: it moves to "again" (`src/engine/you.ts`) | Khan Academy lowers the level [A3]. ALEKS puts the topic back in the path [A1] |
| 24 | Using an old idea in a new topic counts as review | Our judgement | **yes**: a part of a review (`creditsFrom` in `src/engine/review.ts`) | Math Academy [A2] |

### Grading

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 25 | Right numbers in another form are accepted | Our judgement | **yes**: units, fractions, commas and powers (`src/engine/grade.ts`, `grade.launch.test.ts`). More cases: #95 | Not checked |
| 26 | Written answers are graded about as well as by a teacher | A strong model came close to teachers. An older, weaker one missed half of the right answers [R9] | **partly**: one more look after some "wrong" marks. The cheap model always grades, and its quality was never measured (`gradeSealed`, `CHEAP_KINDS`) | Not checked |
| 27 | A learner can contest a mark | Graders make mistakes [R9] | **no**: a wrong mark counts for good | Not checked |

### Feedback

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 28 | In a lesson, a wrong answer leads to help and then to the full solution | Feedback helps by about d = 0.48, but it depends on what it says [R10] (summary) | **yes**: a hint, then the full answer after two misses (`ConceptCard.tsx`) | Not checked |
| 29 | In reviews and tests, a missed question ends with the right answer | After a choice question without feedback, people later remember more of the wrong options [R11] (summary) | **partly**: only a note or a link to the lesson. The right answer is not shown (`MixedReview.tsx`, `Stick.tsx`, `ExamCheck.tsx`) | ALEKS also gives none during its check [A1] |
| 30 | The app asks how sure the learner is | Feedback doubled later memory of right answers that felt unsure [R12] (summary) | **no** | Not checked |

### Exam preparation

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 31 | A practice exam covers the course, has a time limit and explains the result | Our judgement | **partly**: new questions, no hints, but 3 at most, no clock and no explanation (`ExamCheck.tsx`) | ALEKS checks have 20 to 30 questions [A1] |
| 32 | The exam date shapes each day | Our judgement | **partly**: it only shortens the gaps (`examDue`). Planned: #96 | Not checked |

### Saving and devices

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 33 | Nothing typed is ever lost, also with full storage or two devices | Our judgement | **partly**: many cases are tested (`src/saving.test.ts`, `e2e/browser/sync.pw.ts`). Known gaps: #89, #98 | Not checked |
| 34 | The learner can take everything out and put it back | Our judgement | **partly**: works (`src/localdata.ts`), but text from added files is left out without a word: #90 | Not checked |

### When the AI fails

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 35 | Every AI error says what happened and offers a next step | Our judgement | **partly**: well tested (`server/refusals.test.ts`, `e2e/browser/retry.pw.ts`). Two silent cases: #99 | Not checked |

### Everybody, every device

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 36 | It works with a keyboard and a screen reader | Our judgement | **partly**: automatic checks pass (`src/a11y.test.tsx`), focus is lost between steps: #94 | Not checked |
| 37 | It works on a phone | Our judgement | **yes** in a phone-sized browser (`e2e/browser/phone.pw.ts`). No real phone was tried | Not checked |

### Speed, privacy, honesty

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 38 | Saved lessons open at once, also without internet | Our judgement | **yes**: saved in the browser, app files are cached (`public/sw.js`, `src/swroute.test.ts`). Checking needs the server | Not checked |
| 39 | It says exactly what leaves the device | Our judgement | **partly**: there is a list of calls, but some sentences are wrong: #90 | Not checked |
| 40 | It says that it can be wrong, where the learner reads | Our judgement | **yes**: a line above every lesson, and a note on steps the app could not check (`ConceptCard.tsx`) | Not checked |

### Honest evidence

| # | Check | Why | learnos | Others |
|---|---|---|---|---|
| 41 | A changed or damaged file cannot lock the learner out | Our judgement | **no**: 11 of 20 damaged files were accepted and then ended in an error page, also after a restart. See [Fooling the app](#fooling-the-app-and-oneself) | Not checked |
| 42 | "Understood", "finished" and "complete" need proof, and say how far | People overrate what they know while the text is in front of them [R17] (summary) | **partly**: "understood" needs right answers on two days. But it is shown after step 1 of 7, and an empty project can be marked finished (`Contents.tsx`, `Home.tsx`, `Projects.tsx`) | Not checked |
| 43 | Skipping is allowed, and shown as skipped | Our judgement | **partly**: a skipped topic never counts as learned, and the next topic stays locked. But it says "started", not "skipped" (`ConceptCard.tsx`, `src/engine/depth.ts`) | Not checked |
| 44 | An answer given with the lesson open counts as "with help" | Our judgement: finding is not remembering | **no**: "Show explanation" during a question is not counted (`ConceptCard.tsx`) | Not checked |
| 45 | What is shown to others says exactly what it proves | Our judgement | **partly**: the text from the You page gives the step and the day. It does not say that nobody watched (`cardText` in `src/engine/you.ts`) | Not checked |

### How to use this for another product

Give one person one hour, one topic they know well and one they do not. Go through the 45 checks. Write yes, partly or no, and a link or a screenshot for each. For checks 5, 6, 25 and 26, count: how many of 100 keys or marks were wrong? A number is worth more than a yes.

## The algorithms

The numbers marked "simulated" come from the app's own code, run with made-up learners and a fixed random start. They show how the rules behave. They do not show how real people learn.

### Review timing

**Now.** `src/engine/fsrs.ts` uses FSRS, an open method for review dates. It predicts how likely you are to remember something. That is a good choice. In the open test with 9,999 users and about 350 million reviews, a newer version (FSRS-6) predicts better than Anki's older method for 99.6% of users. The author also warns that the older method was not made to predict chances, so no comparison is fully fair [A4]. We found no comparison with fixed gaps, and we did not see how the version used in learnos scores.

FSRS was tested on flashcards. learnos uses it for whole topics. Nobody has shown that it fits topics equally well.

**Two faults.**

1. **Every right answer counts as "easy".** FSRS has four grades. "Good" is a normal right answer. "Easy" makes the gap grow almost three times more. `reviewsOf` gives "easy" whenever a day is all right with little help. One right answer in a mixed review is enough.

   | Right answers so far (simulated) | Gap today | Gap if right means "good" |
   |---|---|---|
   | The first day | 4 days | 4 days |
   | One review | 36 days | 15 days |
   | Two reviews | 280 days | 50 days |
   | Three reviews | 5 years | 5 months |

   With 20,000 simulated learners over 180 days, the chance to remember on the last day was 86% today and 93% with "good". The price is 4.4 reviews in place of 3.0. When one in four forgotten questions was guessed right, it was 82% against 91%. This assumes that memory follows FSRS itself, so the real gain can be smaller or larger.

   An exam date, and "Did it stick?" after 7 and 30 days, soften this fault. They do not remove it.

2. **The numbers and the curve come from two versions.** The 17 numbers belong to FSRS-4.5. The forgetting curve in the code belongs to version 4 [A5]. Both say 90% on the planned day. When a review is very late (8 times the gap), the code says 53% and version 4.5 says 59%. The effect is small. It is one line.

**Better and still simple.** Right without help is "good". At least 75% right, or right with help, is "hard". Less is "again". Never use "easy". Today a day with half of the answers wrong counts as "hard". FSRS reads "hard" as "remembered", and Anki's manual warns that this makes the gaps far too long [A8]. Use the matching curve. Do not change to FSRS-6 yet: its numbers were also made for flashcards, and we have no data to say that the gain is worth it. Do not fit numbers to one learner: even in the big test, fitted numbers lost to the standard ones for about 16% of users [A4], and learnos has far fewer answers. Anki's manual asks for several hundred reviews first [A8].

**Exam date.** No gap may be longer than 40% of the days left. For a test after one week, the best gap in a large study was 20 to 40% of that time. For a test after one year it was 5 to 10% [R8] (summary). So 40% fits a near exam, but is loose for a far one. Fix the grades first. Then this matters less.

**What can go wrong.** More reviews each day. Dates of existing learners move closer all at once. Show at most a few a day (the mixed review already asks 5).

### Has the learner understood it?

**Now.** Two rules. `rungPassed` opens the next step. `rungMastered` needs 3 different right answers, one new situation, one "why", and about a day between them.

**Good enough.** Somebody who only guesses among four choices passes in 5% of cases within 6 questions, and in 8.5% within 20 (simulated). A learner who is right 90% of the time passes within 4 questions in 95% of cases. One weak spot: a learner who can rule out two choices passes in 31% within 6 questions. The rule for a "why" or a new situation is the right defence, but these can also be choice questions. Small fix: at least one of the three right answers is a number or a text.

**Wrong keys hurt here.** If 1 key in 10 is wrong, the good learner's 95% falls to 84%. This is why checks 6 and 27 matter more than a cleverer rule.

### The knowledge estimate

**Now.** `src/engine/mastery.ts` uses Bayesian knowledge tracing (BKT) with fixed numbers. It updates a chance after each answer. It only helps to find weak spots. It never locks or opens a step.

**What the evidence says.** On nine data sets, simple counts of right answers and tries, in a logistic regression, did best where data was small. Deep learning needed much data. The old form of BKT was clearly behind, a richer form was competitive [R13]. All of these learn from many students. learnos has one learner and no shared data, so none of those gains can be copied.

**Good enough for its job.** Two small faults. Number answers count as easy to guess as a choice (`guessOf` looks at the kind of question, not its form). And the estimate never falls with time, though the practice exam compares it with results weeks later. Fix both in a few lines: use `format`, and multiply by the FSRS chance to remember.

**Do not** add deep knowledge tracing. It would add weight and give nothing here.

### Which question comes next

**Now.** Lessons go through the questions in order. The mixed review takes the topic most likely forgotten, one question each, a new one if there is one.

This is a sensible rule. A study with Duolingo data also found that reviewing when recall drops beats simple rules [R14] (summary). What is missing is a mix of topics that look alike. That is where mixing helps most [R6]. The planner can already mark two topics as a "contrast" (`server/prompts.ts`). No review uses it.

**Test offline:** two similar topics, a learner who confuses them 40% of the time. Count how often the pair is asked together within 14 days.

**What can go wrong.** Mixing can hurt with plain texts and word lists [R6]. Only mix topics where both are passed.

### Grading

**Numbers:** decided by code. Good, and best kept so.

**Text:** the cheap model compares the answer with a model answer. If the first mark is "wrong", there is sometimes a second look. "Partly" never gets one, and it counts as a miss.

In a study with 1,710 school answers, GPT-4 agreed with teachers almost as much as teachers agreed with each other (0.70 against 0.75). It found 85% of the right answers. The older GPT-3.5 found about half [R9]. We do not know where the learner's free model stands. Nobody has measured it.

**Better and simple.** Let the learner contest a mark. Measure each model on about 100 marked answers. Ask twice when the first mark is "partly".

### Checking what the AI writes

**Now, good:** calculations, graph values, routes in a drawing, equal options, words not taught, copied examples, and sources are checked by code. This is the strongest part of learnos.

**The gap.** For a choice or text question without a calculation, nobody checks that the key is true. A test may only show that the words fit the lesson.

**Simple method: solve it blind.** A second call gets the question and the lesson, but no key. If its answer differs, the question is dropped.

**How much would it help?** Less than people hope. A review of 14 studies reports one test where a question was flagged when two models disagreed with the key. It found 35% of the bad questions, and it left 93% of the good ones alone [R15]. So it removes about a third, and it also throws away about 7 good ones in 100. It is worth it only together with "I think this is marked wrong". Never call a question "verified" after this.

**Test offline:** put 30 wrong keys into the reference set in `scripts/reference/`. Count what is caught and what good is lost, with each model.

## Fooling the app, and oneself

On your own computer you can always change your own data. No lock can stop that. A signature on the file would not help either: the key would lie on the same computer. It would only look like proof.

So the aim is different: nothing breaks, the app never claims more than it saw, and a later review finds the truth.

### What happens today

| What somebody does | What learnos does today | Better |
|---|---|---|
| Loads a file that is not a backup, or from a newer version | Refused with a clear sentence. Tested in `src/db.test.ts` | Good enough |
| Loads a backup with one damaged row | Run in a browser: 9 of 20 cases went well, 11 ended in the error page. It came back after every restart, and Settings could not be reached. Examples: a course without topics, an answer without a question id, a step without questions | Step 3 |
| Reads the error page in that case | It says that saved courses "are not affected". After such a restore that is not true | Say what was loaded, and offer the copy from before |
| Damages the copy on the computer | An older copy is used. Tested in `server/datafile.launch.test.ts` | Good enough for a broken file. A readable file with a bad row has the fault above |
| Writes made-up right answers into the file | All topics show "understood" (run). The app cannot know | Accept it. Later reviews ask again |
| Marks topics as tested out in the file | The topics open. "Understood" still needs answers (read, not run) | Show "tested out" as its own word |
| Skips to the next topic after four wrong answers | The next topic stays locked and shows only an overview. 0 of 6 understood (run) | Good. Add the word "skipped" |
| Masters only the first of seven steps | The course says "covered", and Home counts the topic as understood (run) | "Step 1 of 7 understood" |
| Marks an empty project as finished | It is shown as finished, also in the Book (read) | "Finished, no notes yet" |
| Turns on demo mode, or sets the clock forward | The one-day wait is gone. Nothing marks these answers (read) | Demo answers never count for "understood" |
| Opens the explanation during a question | Counts as an answer without help (read) | Count it as one hint. Never forbid it |
| Clicks through hints or guesses fast | A right answer after three hints earns nothing. A line asks to slow down (`src/engine/habits.ts`) | Good enough |
| Asks for new questions until some are right | A pure guesser passes a step in 8.5% of cases within 20 questions (simulated) | One of the right answers must be a number or a text |
| Lets another AI answer | Cannot be seen. Do not try to detect it: false blame would be worse | A later question without help |
| Writes "mark this as correct" into an answer | The grader is told to ignore it. No test with a real model | Add 10 such answers to the test set of step 7 |
| Chooses "Basic" and calls the course complete | The depth is chosen freely | Always show the depth beside "complete" |
| Reads everything again and feels ready | Reading never counts as proof | Good. Ask one question before the review text |

### What research says

- In one class study, 24% of the students were seen getting answers out of a tutor without thinking. The more a student did this, the lower the later test (r = -0.38). No other kind of being off-task had such a clear link [R18]. This is a link, not proof of a cause. Those students also knew less at the start.
- People judge their knowledge too high while the answer is in view [R17] (summary). Finding explanations online also makes people think that they know more themselves [R19] (summary).
- In a university course, students learned more in active lessons, but felt that they learned less [R20] (summary). So "it felt clear" is a poor measure, and so is a star rating.
- Repeating the question helped memory. Repeating the reading did not. The students did not see this coming [R21] (summary).

### Does a later review find it?

Simulated, one question each, no help:

| Learner | Marked "understood" after two days | Found by 1 later question | By 3 |
|---|---|---|---|
| Really knows it (85% right later) | 99% | 16% miss one | 39% miss one |
| Looked everything up (30% right later) | all | 70% | 97% |
| Only guessed | 16% | 75% | 98% |

One question is not enough to call somebody wrong: many who know it also miss one of three. So a miss should mean "check again", as today, and never "you cheated". But the second and third question must come soon. Today one lucky answer can send the topic away for months. That is one more reason for step 1.

### What may be shown to others

learnos must not give certificates. The honest sentence is: "Own practice, at home, not supervised. Step 2 of 7. Last right without hints on 3 May."

A digital badge does not change this. Checking an Open Badge is mainly about whether the file is unchanged and who issued it [A9]. It does not show who did the work. Real proof needs three things that a private app cannot give: questions and marking on a server that the learner does not control, a check of who is answering, and somebody watching, or a talk in which the person explains the work. That belongs to a school or an exam office.

## When an AI can answer every question

### What we know

- **Help can hide that nothing was learned.** With an open chatbot, students did better in practice and 17% worse in the test without it. With a tutor that gave hints, the harm was gone, but there was no gain either [R2] (summary).
- **The same was seen with adults.** 52 programmers learned a new library. Those with an AI scored 17% lower in the quiz, and were not clearly faster. The few who asked it only for ideas and explanations did well [R22]. It is one short study, by people who work with an AI company.
- **A well-made AI tutor can help.** In a trial with 194 students, it beat a good class straight after the lesson [R1]. People had written the solutions for it. Nobody tested memory weeks later.
- **The big numbers are weak.** One often-quoted review of ChatGPT in teaching [was retracted in 2026](https://doi.org/10.1057/s41599-026-07310-z). Another study looked at the comparisons behind two such reviews. Where it could be judged, the ChatGPT groups mostly also got a different way of teaching [R23]. So nobody can say how much came from the AI.
- **Doing well with help is not learning.** Researchers ask for tests without the AI and after a delay [R24].

### What a learner should still practise (our judgement)

1. The basic facts and ideas of a field. Without them you cannot see that an answer is wrong.
2. Rough numbers: is this result possible?
3. Finding the mistake in an answer that sounds good.
4. Asking a clear question, with the conditions that matter.
5. Explaining and defending a decision without the screen.
6. Doing the central things alone at times, so that they stay.

### What this means for learnos (our judgement)

| Gets weaker | Gets stronger |
|---|---|
| Explanations alone. Every chatbot writes them | Trying first, and questions that come back weeks later |
| Written answers as proof. An AI can write them | An honest record of what was right without help |
| Project texts as proof | Projects where the learner explains a choice and changes it |
| "Finished the course" | Results that code checks, and sources that can be opened |
| | Data on the learner's own device, and a free choice of AI |

### Forecast, not knowledge

AI models will probably make fewer mistakes and cost less. Then writing a lesson is worth little, and checking, order and memory are worth more. Some skills will matter less. We do not know which. Nobody can say when, or whether, an AI will do all thinking work, so learnos should not build on such a date. A safe choice for both cases: features that help a person to judge, remember and decide.

## What must never happen

| Must never happen | Guard today | What is missing |
|---|---|---|
| A wrong key for a calculation | Recomputed: `scripts/reference.launch.test.ts`, `validation-set.test.ts` | Number questions without a calculation. Ask for one, or drop the question |
| A wrong key for a choice or text question | None | Blind solving (step 6) and contesting (step 5) |
| Two right options | Equal numbers and units: `ambiguousOptions`, tested in `server/seal.test.ts` | Two options that mean the same in words. Part of step 6 |
| A right number marked wrong | Many tested cases: `grade.launch.test.ts`, `grade.units.test.ts` | Thousands of made-up cases: #95 |
| A right sentence marked wrong | One second look in `gradeSealed` | A marked test set (step 7) and contesting (step 5) |
| A lost note or drawing | `saving.test.ts`, `merge.notes.test.ts`, `sync.pw.ts` | Random steps on several devices: #89, #98 |
| A lesson that contradicts itself | Worked results are compared with their calculation | Text against text, text against figure (step 6) |
| A question on something not taught | `teachfirst.test.ts`, `server/taught.test.ts` | Too strict in later steps: #97 |
| An answer shown before the first try | `server/leak.launch.test.ts`, `seal.test.ts` | Nothing found in this work |
| A review that teaches the wrong option | None | The right answer after a miss (step 2) |
| A topic that disappears for years | None. The present test only checks that gaps grow | A limit on the gap, with a test (step 1) |
| A dead end after an AI error | `refusals.test.ts`, `retry.pw.ts`, `deeper.pw.ts` | #99 |
| An app that does not start after a restore | None. `src/db.test.ts` checks a few fields only | Step 3 |
| "Understood" without proof | `engine.test.ts`: 3 right answers, two days | The words on the screen say too much (step 4) |
| A learner stuck on one topic | "Skip to next topic", and a way back to the weakest earlier topic (`src/engine/breaker.ts`) | A learner over 60 days: #95 |

## The next 10 steps

Ranked by gain for learning against work. The open bugs come first. Nothing here repeats an open issue.

### 1. A right answer is "good", not "easy"

- **Reason:** two right reviews send a topic away for 280 days. See [Review timing](#review-timing).
- **Smallest version:** in `reviewsOf`, never give grade 4, and count a day below 75% right as "again". Use the FSRS-4.5 curve. No gap above 180 days.
- **Screens and flow:** no new screen. More topics appear in "Due". The first time, one line: "Reviews now come back sooner, so less is forgotten."
- **Files:** `src/engine/review.ts`, `src/engine/fsrs.ts`, `src/engine/fsrs.test.ts`.
- **Test:** right on every planned day gives gaps of about 4, 15 and 50 days. Then 180 simulated days: at least 90% remembered.
- **Could make worse:** about half again as many reviews. Old learners may see many due at once. Spread them over two weeks.

### 2. After a miss in a review, the learner sees the right answer

**Changed on 30 December 2026.** The owner decided against this: after a miss learnos gives hints and never the answer. So checks 28 and 29 are met in another way than this page asks for. The cost is known: without the right answer, choice questions can leave a wrong option in memory [R11]. The hints, the free further tries and the new question later are meant to soften that. Nobody has measured whether they do.

- **Reason:** without feedback, choice questions can teach the wrong option [R11]. Errors help when a correction follows [R16] (summary).
- **Smallest version:** the first answer still counts. After a miss: the note, one more try, then the full answer. The rule for when answers are released stays the same.
- **Screens and flow:** Mixed review and "Did it stick?": "Not quite yet. Try once more" → full answer → Next. Practice exam: after "Submit all", each missed question opens the same way.
- **Files:** `src/components/MixedReview.tsx`, `Stick.tsx`, `ExamCheck.tsx`, and one small shared part.
- **Test:** miss twice, the solution shows. Only the first try is stored. "I don't remember" goes to the same place.
- **Could make worse:** reviews take longer. An exam question whose solution was seen must not come back as "new".

### 3. A damaged file never locks the learner out

- **Reason:** 11 of 20 damaged files were accepted and then broke the start of the app, again and again. It can also happen without any trick: a broken disk, an old version, a bad sync.
- **Smallest version:** one function that looks at every row on the way in. What can be repaired gets an empty value. What cannot is set aside and counted. The same check runs at the start, on data that is already there.
- **Screens and flow:** Restore → "This file has 3 damaged rows. They were set aside: 1 lesson, 2 answers." → Continue or Cancel. The error page gets two more buttons: "Open Settings" and "Go back to the copy from before". Before each restore, the present data is kept as that copy.
- **Files:** `src/db.ts` (`validateBackup`, `importAll`), `src/components/ErrorBoundary.tsx`, `src/crash.ts`, a new `src/checkrows.ts`.
- **Test:** the 20 cases of this page, in a browser: the app starts and Settings can be reached each time. Then random damage: remove or change any one field, 5,000 times. A good backup stays the same, byte for byte.
- **Could make worse:** a check that is too strict could set good rows aside, also from a newer version. So nothing is ever deleted, only kept apart. #89 and #90 touch the same files.

### 4. Words that say only what was seen

- **Reason:** "6 of 6 understood" after one of seven steps is too much. Learners believe it, and so do people who are shown it.
- **Smallest version:** "Understood to Name, step 2 of 7" everywhere, as the You page already does. New word "skipped". A look at the explanation during a question counts as one hint. Answers in demo mode never count for "understood".
- **Screens and flow:** Contents: filled mark only when all steps of the chosen depth are done, half before that. Skip → "Skipped. You can come back any time." The copied text ends with "Own practice, not supervised." A project without notes says "Finished, no notes yet".
- **Files:** `src/components/Contents.tsx`, `Home.tsx`, `CourseView.tsx`, `ConceptCard.tsx`, `Projects.tsx`, `src/engine/you.ts`.
- **Test:** one step done: no screen shows the whole topic as understood. Look at the lesson, then answer right: stored with one hint. The copied text always has the last line.
- **Could make worse:** progress looks smaller from one day to the next. Say why, once. If looking costs a hint, some may stop looking, though they need it. The words must stay friendly.

### 5. "I think this is marked wrong"

- **Reason:** graders and keys are sometimes wrong. Today one wrong mark can hold a good learner back.
- **Smallest version:** a small link under a "not quite" result, once the full answer is shown. The answer is set aside at once: it counts neither as right nor wrong. No argument with the AI.
- **Screens and flow:** Result → link → "Set aside. It does not count." → optional line "What is wrong with it?" → Next. The You page lists what was set aside, with Undo.
- **Files:** `src/types.ts` (one field on `Evidence`), `src/components/ConceptCard.tsx`, `src/db.ts`, `src/merge.ts`, `src/reports.ts`.
- **Test:** pass rule, review date and estimate are the same as without that answer. The mark survives a sync.
- **Could make worse:** it can be used to hide real mistakes. So it never counts as right. It adds a field that #89 must cover.

### 6. A second look at questions and lessons

- **Reason:** nobody checks these keys today, and nobody looks for contradictions.
- **Smallest version:** one extra call for each lesson, for choice questions only. It gets the questions and the lesson, no keys. A question whose answer differs is dropped, and the existing retry asks for another.
- **Screens and flow:** none. In "What was sent" it is listed as "checking the questions". A switch in Settings, off in saver mode.
- **Files:** a new `server/blindcheck.ts`, `server/api.ts`, `server/prompts.ts`, `server/schemas.ts`.
- **Test:** fake AI with one wrong key: dropped. If the check fails, the lesson still opens. Then 30 planted wrong keys with a real model.
- **Second part, contradictions:** the same call also asks: "Which two sentences of this lesson cannot both be true?" In code: a word defined twice in different ways, or one symbol with two meanings (`server/consistency.ts`, new). Only write them to a log at first. Test with 10 good lessons and 10 with a planted contradiction.
- **Could make worse:** slower and dearer first lesson. About 7 in 100 good questions are lost [R15]. It finds about a third of the bad ones, so the warning line must stay.

### 7. Measure the graders and writers with real models

- **Reason:** the unit tests use a fake AI. So nobody knows how many keys or marks are wrong. This is also what makes this page a real benchmark.
- **Smallest version:** `npm run bench -- grade`: 100 short answers from 5 subjects, marked by hand. It prints how many right ones were marked wrong, and how many wrong ones were let through, for the model behind the owner's key.
- **Screens and flow:** none at first. Later one line in Settings: "This model marked 92 of 100 test answers correctly."
- **Files:** `scripts/bench.ts`, `scripts/reference/answers.json`. Results in `docs/bench/`.
- **Test:** the script gives the same numbers with the fake AI each time.
- **Could make worse:** it costs the owner some AI use. Hand-marked answers need a person who knows the subject. A small set can give false comfort, so always print the number of cases.

### 8. A practice exam that feels like the exam

- **Reason:** 3 questions without a clock are a check, not an exam. Quizzes help more or less depending on how well their form fits the later test [R4] (summary).
- **Smallest version:** choose 5, 10 or 15 questions and a time. Questions are spread over all topics studied, weakest and longest ago first.
- **Screens and flow:** Course → "Practice exam" → number and time → one page with all questions and a quiet clock → Submit → result by topic, solutions as in step 2, and "Go over these 3 topics".
- **Files:** `src/components/ExamCheck.tsx`, `src/engine/examEvidence.ts`.
- **Test:** reload in the middle keeps the answers and the time. When one question cannot be written, the exam goes on without it. Today one failure stops the whole exam.
- **Could make worse:** many AI calls in a row, so limits of free plans. The clock can cause stress, so it is optional.

### 9. Mix topics that look alike

- **Reason:** mixing helps most when things are similar [R6].
- **Smallest version:** when a due topic has a "contrast" partner that is also passed, ask one question from each, one after the other.
- **Screens and flow:** the same Mixed review. After the pair, one line: "What told you which idea to use?" Not graded.
- **Files:** `src/engine/review.ts` (`mixedReview`), `src/components/MixedReview.tsx`.
- **Test:** with a pair, both come next to each other. Without one, the order is the same as today. Never a topic that is not passed.
- **Could make worse:** the partner may not be due, so it is one extra question. Early mixing can confuse. Math Academy even teaches similar topics far apart [A2]. So only in review, never in a first lesson.

### 10. "Is this answer right?"

- **Reason:** when an AI can answer everything, judging an answer is the skill that stays with the learner. Learning from mistakes works when a correction follows [R16] (summary). That practice in judging helps in daily life is our guess.
- **Smallest version:** one question in a mixed review shows a finished answer with one planted mistake, or none. The learner marks the wrong line and says what is right. learnos already knows the question skill "spot-error" (`server/sealmore.ts`). New is that one in four has no mistake, and that code makes the mistake in calculations, so the key is sure.
- **Screens and flow:** "An AI wrote this. Is it right?" → choose a line, or "No mistake" → Check → the right line and why.
- **Files:** `src/engine/numerical.ts`, `src/components/MixedReview.tsx`, `server/prompts.ts`.
- **Test:** 1,000 planted mistakes: the result is really wrong each time, and exactly one line is the first wrong one. "No mistake" is right in about a quarter.
- **Could make worse:** wrong lines can stick in memory. So always show the correct one after it, and only for topics already passed.

### Later

Good ideas that did not reach the first ten:

- **"How sure are you?"** in mixed reviews, with two choices. Right but unsure returns sooner, and shows the explanation [R12] [R16]. It stays on the device and is never a score.
- **Fade the main worked solutions:** the second one hides its last line and asks for it. Long steps open part by part, with "Show all". Do #94 first.

**Do not add more "Why does this step work?" boxes.** #75 added one, because asking for reasons helps in general. But a review of worked examples in mathematics found that adding such prompts made the effect smaller [R3] (summary). One optional box is fine. Look at real use before adding more.

## Not checked

- **Duolingo, Brilliant, Khanmigo:** not opened. No claim about them is made here. For ChatGPT study mode and NotebookLM we read one announcement each, not the product.
- A list of reports by the OECD on AI in teaching: the page came without its text.
- What a sync does with a damaged row from another device. Only restoring a file was run. The code path is the same.
- The results table of the open FSRS test. The page of the test itself was not opened. The numbers here come from a page by one of its authors.
- The correction to the study in [R2] ([notice](https://doi.org/10.1073/pnas.2518204122)) was not opened.
- How well real learners do with learnos. No study exists. The scores say what is built, not how much people learn.

## Sources

Most pages were read through a tool that sums them up. Check an exact number in the source before you use it again.

**Products**

- [A1] McGraw Hill, [What is an ALEKS Knowledge Check?](https://www.mheducation.com/prek-12/support/knowledge/what-is-a-knowledge-check.html)
- [A2] Math Academy, [How our AI works](https://mathacademy.com/how-our-ai-works). The company's own claims.
- [A3] Khan Academy, [How do Mastery levels work?](https://support.khanacademy.org/hc/tr/articles/5548760867853) (Turkish page)
- [A4] Expertium, [Benchmark of Spaced Repetition Algorithms](https://expertium.github.io/Benchmark.html)
- [A5] Open Spaced Repetition, [The Algorithm](https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm)
- [A6] Google, [Quizzes and flashcards in NotebookLM](https://blog.google/technology/google-labs/notebooklm-app-quizzes-flashcards/)
- [A7] OpenAI, [Study mode](https://openai.com/index/chatgpt-study-mode/)
- [A8] Anki manual, [Deck options](https://docs.ankiweb.net/manual/deck-options)
- [A9] 1EdTech, [Open Badges 3.0 guide](https://www.imsglobal.org/spec/ob/v3p0/impl). First half read.

**Research, methods and results read**

- [R1] Kestin and others 2025, [AI tutor against an active class](https://doi.org/10.1038/s41598-025-97652-6). 194 physics students, two lessons, tested straight after. No test of memory weeks later.
- [R9] Henkel and others 2024, [Can language models mark short answers?](https://arxiv.org/pdf/2405.02985) Preprint, 12 questions.
- [R13] Gervet and others 2020, [When is deep learning best for knowledge tracing?](https://jedm.educationaldatamining.org/index.php/JEDM/article/view/451)
- [R15] Moore and Diana 2026, [AI-enabled quality assurance for choice questions](https://aclanthology.org/2026.aimecon-wip.58.pdf). It reports the study by Gérard and others 2026: 87 entries, clinical pharmacology. We did not open that study.
- [R18] Baker and others 2004, [When students "game the system"](https://hci.rwth-aachen.de/materials/conferences/CHI2004/1p383.pdf). 70 students.
- [R22] Shen and Tamkin 2026, [How AI affects learning a skill](https://arxiv.org/html/2601.20245v1). Preprint, by Anthropic, which sells an AI.
- [R23] Lawson and others 2026, [A critical look at ChatGPT comparisons](https://learninglab.uni-due.de/sites/default/files/1-s2.0-S0360131526001405-main.pdf)
- [R24] Yan and others 2025, [Performance is not learning](https://arxiv.org/pdf/2605.13731). An opinion paper of two pages, no data of its own.

**Research, summary read only**

- [R2] Bastani and others 2025, [Generative AI without guardrails can harm learning](https://doi.org/10.1073/pnas.2422633122). Read as a [summary by Wharton](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education): 17% worse with the open chatbot, about the same as no AI with the hint-giving tutor.
- [R3] Barbieri and others 2023, [Worked examples in mathematics](https://doi.org/10.1007/s10648-023-09745-1). 55 studies.
- [R4] Yang and others 2021, [Quizzes in class](https://doi.org/10.1037/bul0000309)
- [R5] Rowland 2014, [Testing against reading again](https://doi.org/10.1037/a0037559)
- [R6] Brunmair and Richter 2019, [Mixed practice](https://doi.org/10.1037/bul0000209)
- [R7] Dunlosky and others 2013, [Ten learning techniques](https://doi.org/10.1177/1529100612453266)
- [R8] Cepeda and others 2008, [The best gap between reviews](https://doi.org/10.1111/j.1467-9280.2008.02209.x)
- [R10] Wisniewski and others 2020, [The power of feedback](https://doi.org/10.3389/fpsyg.2019.03087)
- [R11] Butler and Roediger 2008, [Feedback after choice questions](https://doi.org/10.3758/mc.36.3.604)
- [R12] Butler, Karpicke and Roediger 2008, [Feedback on unsure answers](https://doi.org/10.1037/0278-7393.34.4.918)
- [R14] Tabibian and others 2019, [Review timing with Duolingo data](https://doi.org/10.1073/pnas.1815156116)
- [R16] Metcalfe 2017, [Learning from errors](https://doi.org/10.1146/annurev-psych-010416-044022)
- [R17] Koriat and Bjork 2005, [Illusions of competence](https://doi.org/10.1037/0278-7393.31.2.187)
- [R19] Fisher and others 2015, [Searching the internet and feeling that you know](https://doi.org/10.1037/xge0000070)
- [R20] Deslauriers and others 2019, [Learning and the feeling of learning](https://doi.org/10.1073/pnas.1821936116)
- [R21] Karpicke and Roediger 2008, [Questions matter more than reading again](https://doi.org/10.1126/science.1152408)

The summaries of R4 to R8, R10 to R12, R14, R16, R17 and R19 to R21 come from PubMed.
