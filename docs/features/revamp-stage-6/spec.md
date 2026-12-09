# Revamp stage 6: taking a test and graded results

Living spec for stage 6 of the LMS revamp. It describes the code on main (one commit per behavior, one test-harness commit and this spec's docs commit, on top of stage 5 at `a0f601f6`; built on branch `feat/revamp-stage-6`).

- The behaviors below restate what the code does, so this file stands alone. The stage's decision log lives in the workspace `tmp/revamp-stage-6/DECISIONS.md` (not committed).
- Stage 6 restyles the student's test page while taking a test, after submitting a test (the "waiting for grades" page) and on a graded result, on a phone and on a computer.
- Stage 5 (student shell, test page header, "Your test is submitted" notice, redo notice) is the base. Stage 6 reverses one rule of stage 5's spec, section 14 "After handing in": a handed-in test now shows a pinned bar and a back button (see behavior 18), and no longer hides the bar. Stage 5's other words and layout stay.
- "Teacher" in the UI is the school-admin role in code. "Practice" is a test the teacher set to show the right answer after each submitted answer.
- No stored data changes: no new collections, fields or indexes. Flags live only in the student's browser.

## Status

- All 24 behaviors done, one commit each, plus one harness commit (the tour clock) and the spec commit (see [Commits](#commits)). Review fixes live inside the owning behavior commits, except the cases named under Commits.
- Behaviors 1-4 are the pinned bar and answer cards, 5-6 flags and the submit check, 7-9 the graded result, 10 the practice reveal, 11-15 phone layouts, the code box and photo answers.
- Behaviors 16-24 were built after the rebase onto stage 5: the bar under the top bar, the flag tip, the graded result bar and score card, the phone graded card, the waiting bar, the "Redo requested" badge, the hidden duplicate title and plain picks on the waiting page.
- Final check at the tip: see [Verification](#verification).

## Behaviors

### 1. Pinned bar while taking a test

- A student taking a test sees a bar pinned under the top of the page with the test name, "x / N answered" (a status element), the time left for a timed test and one box per question.
- The boxes wrap onto more rows on a long test and on a narrow phone; the bar never scrolls sideways.
- A box is filled when its question has a saved answer. A box jumps to its question card, and the jump leaves the card clear of the pinned bar.
- A test with no questions draws no boxes. A timed test that has started still draws the bar with the countdown, and no Submit test.
- The bar has rounded corners and a border, like the cards below it.
- Opening a test that already has a saved answer scrolls once to the first question without one and focuses its card. A first visit, or a test with every question answered, opens at the top; later saves never move the page.
- When the timer hands the test in after the login ended, a box pinned to the bottom of the screen says "You were signed out. Sign in again to submit the test." with a "Sign in" link that opens in a new tab.

### 2. The box on screen has a ring

- Exactly one box is "current" and carries a ring: the first box at the start, then the question card that is on screen. When no card is on screen the last current box stays.
- The same word, "current", names the ring in the bar and in the phone sheet.

### 3. Answer cards: Save answer, Edit answer, Cancel

- Each answer card has Save answer ("Saving…" while it saves), then Edit answer and Cancel after a save. A submitted choice pick shows in a read-only list of two columns in JetBrains Mono (see behavior 12); the picked option uses the app's teal through theme tokens.
- A written answer is trimmed when saved: the first-line indent and trailing blank lines are dropped.
- Editing a photo answer replaces all submitted photos and says so ("These photos replace the 2 you submitted"). Cancel keeps the old photos, and picks made before Cancel or a save are cleared.
- A save after the login ended keeps the typed answer, picks or chosen photos and shows "You were signed out. Sign in again to save your answer." with a "Sign in" link that opens `/student/login` in a new tab.

### 4. Flag a question for review

- Each answer card has a flag button; a flagged question's box in the bar shows the flag. Practice tests get flags too; the teacher's Student view shows none.
- A flag is a private reminder: it never reaches the server or the grade.

### 5. Flags stay on this device

- Flags are saved in the browser under the student id and the test id, so a reload keeps them and another student on a shared school computer does not see them.
- Flags are cleared once the test is handed in, by any path: the student's Submit test, the timer, or the page opening on a handed-in test with no redo under way, which covers a server hand-in on expiry. During an open redo they are never cleared, and reloads keep them.
- Flags of a deleted question are ignored. A sign-out leaves them on the device.
- One sentence tells the student this, in the same words beside a flagged card's flag button (from 768px up), in the phone Questions sheet and in the submit check's flagged group: "Flags stay on this device and clear when you submit the test."
- The flag store is created per page, inside the test-taking provider, and read with `useSyncExternalStore`; hooks used outside the provider return no flags. The provider gets a handed-in flag from the page and, in one effect, either drops the saved flags (handed in, no redo) or reads them back, so the two never race.

### 6. Submit check

- Submit test lives in the desktop bar and in the phone Questions sheet; the old button at the page bottom is gone.
- Pressing it opens a check titled "Submit test for grading?" ("Submit test?" on a practice test). On a computer it says "You can't change your answers after you submit.", led by "You answered N of M questions." only when every question is answered. On a phone it always says "You've answered N out of M questions.", adds "N questions unanswered." when some are, and ends with "You won't be able to edit your answers after submission." Below come groups for Not answered, Not saved and Flagged, each as boxes that jump back to the question (label such as "Go to question 3, not answered, flagged"). A jump closes the check, scrolls to the card and focuses it.
- "Not saved" lists questions with a typed, picked or photographed answer that was never saved, and questions whose saved answer was edited afterwards and not saved again, under "Save these first, or your changes won't be handed in." A written answer counts as changed only after the save's trim. Unsaved text is still lost when the timer runs out or the student leaves.
- The check never blocks: the test hands in with gaps and with flags. The flagged group reads, in order: "It is answered.", "Both are answered." or "All are answered." when every flagged question is answered; "Flags don't stop you submitting." on a phone; then the shared flag sentence (behavior 5).
- A refusal message from the server is cleared when the check reopens. A hand-in after the login ended shows "You were signed out. Sign in again to submit the test." with a "Sign in" link that opens in a new tab.

### 7. Graded result card

- A graded card shows a badge "N / 100" (hidden on a practice test, see [Page states](#page-states)), the student's answer, the teacher's feedback under it and the explanation. The colour follows the score: 100 green, 1-99 amber, 0 red.
- A full-marks card folds only the question behind "Show question" in the card head; answer, feedback and explanation stay open.
- A skipped choice question shows "No answer — 0" and its explanation, with no option marked correct. A practice test shows no "No answer — 0" (see behavior 10).
- Long unbroken feedback or explanation text wraps inside the card on a phone.

### 8. Written answer next to the correct answer

- Plain style (the default) shows the group "Your answer and the correct answer" side by side. The correct text is the grader's solution, or the question's model answer when the grader wrote none (an empty solution counts as none). The correct side shows only when the student answered.
- Diff style keeps the line-by-line viewer titled "Your answer" and "Correct answer", with the same fallback; it is one column on a phone, where the library draws only the left title.
- The diff keeps a 600px minimum and scrolls inside its own box on a phone.

### 9. A blank question on a graded result

- A written question left blank shows its explanation once grades and correct answers are visible. The model answer stays hidden, so a skipped question does not give away the solution.
- Explanations appear with the graded result, never on the "waiting for grades" page, even when correct answers show on submit.

### 10. Practice reveal

- A practice test shows, after each submitted answer, "Correct" or "Not quite", the right answer and the explanation, for single choice, multiple choice and written questions.
- A single choice is judged by its pick. A multiple choice says "Correct" only when the picks equal the key, otherwise "Not quite"; the options are marked like the single-choice board. The practice reveal is built in the server component and passed to the card as a ready view, so no option correctness reaches a client prop.
- A wrong picked option in the practice reveal has its border in the destructive colour token.
- A written practice reveal sits under the saved answer: "Compare with the model answer" as a green model-answer box, or a diff in diff style. When the answer equals the model answer in diff style, the green box shows. A reveal with only an explanation shows just the explanation and "Attempt N".
- While the student edits an answer the reveal hides; it returns after the new save and Cancel restores it.
- No practice photo reveal. While the student can answer, a notice "This practice test isn't graded." sits between the bar and the questions.
- On a handed-in practice test a skipped question shows "Not answered", its options unmarked in the same two-column layout as answered ones (for a choice question), and its explanation once correct answers are visible. The model answer stays hidden.

### 11. Phone: Questions sheet

- Below 768px the boxes sit behind a "Questions" button that opens a bottom sheet capped at 85% of the height. The sheet head reads "N of M answered", plus " · K flagged" only when K is above 0.
- Boxes in the sheet are 44px; the sheet shares the bar's box component. It closes when the screen grows past 768px and draws no button on a test with no questions.

### 12. Code box for written answers

- A written answer types into a monospace box that keeps indentation, never wraps and scrolls long lines sideways, on a phone and on a computer. The font is JetBrains Mono (Vietnamese subset), loaded in its own module and used on the box, on saved written answers (which turn ligatures off in their classes) and on choice options: the radio and checkbox labels, the saved-picks list and the practice option cards; the app's `--font-mono` stays Geist Mono.
- The box is 16px on phones (so iOS does not zoom) and 13px on desktop; saved written answers are 13px. Placeholder "Type your answer here...". No autocorrect or spell check.
- Tab inserts 4 spaces; on a multi-line selection it indents each line. Shift+Tab outdents and keeps the selection. Escape then Tab leaves the box; a visually hidden description "Press Escape, then Tab, to leave the box" tells screen readers. Key handling is skipped while an IME is composing.
- One shared component, `AnswerCodeText`, shows saved written answers (answer card, practice model answer, handed-in answer, graded card) with its own horizontal scroll.

### 13. Photo answers

- A photo answer offers "Take photo" (below 768px only, since desktop browsers ignore the camera hint) and "Choose photo" everywhere, and shows thumbnails of the picked photos, each with a remove button.

### 14. Phone: submit check

- Below 768px the submit check is a bottom sheet with the same groups, a line "You've answered N out of M questions.", "N question(s) unanswered." only when N is above 0, and the buttons Submit test and Keep working. It closes on Escape or Keep working, not on a tap outside.
- Submit test inside the Questions sheet closes the sheet, then opens the check.

### 15. Phone: graded card stack

- Below 768px a graded question stacks the answer, the teacher's feedback, the explanation and, last, the correct answer.

### 16. Bar under the top bar

- The question bar pins right under the student top bar, and a jump from a box lands the question title below both bars, on a phone and on a computer.
- A graded card and a student answer card use a 14rem jump margin until the bar is measured; the shared card's 10rem default stays for teacher pages.

### 17. Flag tip on the timed start page

- The timed start page tells the student they can flag a question to come back to it. Computer: "Flag a question to come back to it. Only you see flags." Phone adds "They clear when you submit."

### 18. Graded result bar

- A graded test shows a pinned result bar with the test name, a "Graded" badge, the score ("80 / 100", whole numbers), a legend, a back button and one box per question.
- The back button returns to the page the test was opened from: "Back to My courses" (`?from=home`), "Back to All results" (`?from=results`), else "Back to course".
- A box is coloured by its result: full marks, partly right or wrong (a blank question counts as 0, wrong). Its name reads "Question N: S / 100, full marks|partly right|wrong", plus ", current" on the ringed box. A box jumps to its graded question.
- An answered question with no grade is a grey "not graded yet" box, listed in the legend only when one exists. The legend otherwise names the three results.
- The nav keeps the name "Question navigator". The bar draws only on a handed-in test with released grades, no open redo and not a practice test.

### 19. Score card

- A graded result opens with a score card under the bar and above the questions: one line per question type, a note when the teacher is holding the correct answers back, and the teacher's comment. The score is on the bar, not the card.
- The type line reads "N of M correct" for single choice and "N of M full marks, K partly right" for multiple choice, written and photo; the partly-right clause appears only when K is above 0.
- When the correct answers are held back and at least one question was not full marks, the card says "Your teacher hasn't shared the correct answers yet."
- The total score is a whole number on the bar (66.7 shows as 67): the shared average is already rounded and the page rounds it again, which changes nothing. A box shows its question's grade as stored.

### 20. Phone graded card

- On a phone a graded result shows the score card first, then a strip with the score and the result boxes that pins under the top bar while the student scrolls, then the questions. The legend is hidden on a phone.
- The strip's box area is capped at 98px (3 rows of boxes and the ring's room) and scrolls inside itself, following the ringed box without moving the page.

### 21. Waiting bar

- After hand-in, while grades are not out, the pinned bar shows every question as a grey "Question N, answered, not graded yet" box and the same back button as the result bar, above stage 5's "Your test is submitted" message.
- A blank question is a dashed box "Question N, left blank". The legend shows only while a blank box exists: it lists "Left blank", and "Not graded yet" beside it while an answered question waits.
- The bar carries no score. On a phone the same strip pins under the top bar with the same 3-row cap and the message keeps its place after it. A handed-in practice test shows no bar.
- The waiting and result bars share one frame and one title row, and live in their own files beside the taking bar.

### 22. "Redo requested" badge

- During an open redo the bar's title row shows an amber "Redo requested" badge next to the test name.
- Stage 5's redo notice says the goal in plain words at every width: "Change any answer, then hand the test in again." after a hand-in, "Finish your answers, then hand the test in." before one, and "You get the full time limit again." on the timed start page after an earlier hand-in (with none, only the heading and date).

### 23. One title on screen

- While the taking bar shows the test name, the page header's title is visually hidden at every width but stays the page's h1. Under the result or waiting bar the title is hidden from 768px up only, because the phone strip has no title row.
- The header badge is hidden from 768px up while the result or waiting bar shows the same status, and at every width while the taking bar shows "Redo requested".
- On a page that draws no bar (an untimed test with no questions, a handed-in test with no questions, a practice hand-in) the header keeps its visible title and badge.

### 24. Plain picks on the waiting page

- Before grades are out, a handed-in choice answer shows the student's pick plainly: no right or wrong colour and no outline on a missed correct option. Result boxes differ by colour only after release.
- Outside practice, until grades are released and correct answers are visible, the options reach the answer card with every option marked not correct, so the answer key is not in the page data.

## Page states

- The test page works out one state per request, the `TestPageView` enum in `T/test-page-view.ts`, from the submission, redo, practice, grade-visibility, average, question-count and timed-start facts. Every show/hide rule on the page reads it.
- Start gate: a timed test with questions the student has not started. Taking: answering with no redo. Taking redo: answering again after the teacher reopened the test.
- Waiting for grades: handed in, grades not out, not practice, with questions; the grey waiting bar draws. Submitted with no bar: the same, for a practice test or a test with no questions.
- Graded result: handed in, grades visible, not practice, an average exists and there are questions; the result bar, score card and score badges draw. Practice released: handed in, grades visible, on a practice test, including one graded before the switch; no result bar, score card or per-question score badges. Released with no result: grades visible but no average or no questions.
- Small helpers on the enum answer "can the student answer", "is the test waiting for grades", "are grades released" and "does a bar draw".

## Answer-key gates

- The server page removes the model answer and the explanation from the questions it hands to the page unless an open case applies: a practice test after an answer, or a graded test with grades and correct answers visible. Written and choice explanations use the same filter.
- A blank question on a graded result, or on a handed-in practice test with correct answers visible, opens only its explanation, never the model answer.
- The practice view is computed on the server; option correctness stays out of client props.
- The result bar and the score card (score, result colours, teacher's comment) draw only when grades are released, no redo is open and the test is not practice, including a test switched to practice after it was graded; the graded cards' "N / 100" badges hide there too, while a card's border tint, "Auto-graded" label and a blank card's "No answer — 0" stay. Result data is computed only under that gate, so an open redo's page data holds no old score.
- Outside practice an option's correctness shows only once grades are released and correct answers are visible; in practice it shows per question after that question's answer.
- The page scrubs choice marks before the section sees them: while the student can still answer, including a redo on a graded test, no option reaches the section marked correct. The one exception is an answered question on a practice test.
- On the waiting page the bar sees only each question's order and whether it is answered; no score, grade or correctness reaches it.
- Unit tests capture the filtered `questions` prop given to the section, because DOM absence alone does not prove the filter, and each "stays hidden" check first asserts that a capture happened, so an empty capture cannot pass it.

## Flags on the device

- Storage key is the student id plus the test id. If the server hands a test in while the student is away and a redo starts before they reopen it, the old flags reappear on the redo (accepted).
- Flags use the browser's storage only; no tab sync (accepted, below).

## Phone and computer layouts

- The switch is at 768px (`md`) for the Questions sheet, the submit sheet and the stacked graded card. Stage 5's top bar uses the same width.
- The bar's own height is measured and written to `--question-jump-offset`; a small context hands the same number to the box tracker.
- The student layout declares `--student-top-bar-height` (3.5rem, 4rem from 768px) on a wrapper around the top bar and the page, matching the top bar's own height; the window stays the scroller. An e2e pins the two together.
- Width alone picks the layout: a sideways phone gets the computer layout.
- The "Graded" and "Submitted — waiting for grades" badges sit in the bar on computers and in the page header on phones. "Redo requested" sits in the taking bar at every width. "In progress" stays in the header.
- On a graded phone page the order is score card, strip, questions; the waiting page keeps its own order.
- On a handed-in page too short to scroll, the ring starts on question 1.

## Key files

Path short forms: `T/` = `src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/`.

- Bar and boxes: `T/question-navigator.tsx`, `question-navigator.state.tsx`, `question-navigator.ui.tsx`, `question-jump-offset.state.tsx`, `first-unanswered.ts` (where a returning student lands).
- Taking a test: `T/test-taking.state.tsx` (flag store and provider), `flag-button.tsx`, `answer-form.tsx`, `answer-card-footer.tsx`, `answer-image-picker.state.tsx`, `countdown.state.tsx`, `submit-test-button.tsx` (check and phone sheet), `test-questions-section.tsx`.
- Practice: `T/practice-reveal.tsx`, `practice-notice.tsx`.
- Graded result: `T/graded-question.tsx`, `graded-question.ui.tsx`, `graded-diff.tsx`, `explanation-box.tsx`, `blank-question-note.tsx`, `score-tone.ts`, `score-card.tsx`, `question-results.ts`, `result-box-class.ts`.
- Result and waiting bars: `T/result-navigator.tsx`, `result-navigator.ui.tsx`; redo wording in `redo-notice.tsx`; the header badge and hidden title in `src/app/student/(dashboard)/_ui/page-header.ui.tsx`; the top-bar variable in `src/app/student/(dashboard)/layout.tsx`; the start-page tip in `start-test-gate.tsx`.
- Page and answer-key filter: `T/page.tsx`; the page state: `T/test-page-view.ts`.
- Shared: `src/components/student-answer-controls.ui.tsx`, `answer-code-text.tsx`, `student-question-card.ui.tsx`, `student-view-list.ui.tsx`, `src/lib/fonts/answer-mono.ts`, test helpers `src/tests/screen-width.ts` and `src/tests/setup.ts`.
- E2E: `e2e/flag-for-review.test.ts`, `question-navigator.test.ts`, `result-bar.test.ts`, `graded-card-phone.test.ts`, `answer-reveal-flow.test.ts`, `student-layout.test.ts`, plus updates to `redo-flow`, `mc-edge-cases`, `timed-test-recovery`, `lms-flow`, `grading-hub-flow`, `question-remark`, `image-answer-annotation-flow`. New helper `e2e/submit-whole-test.ts` hands a test in through the submit check for the specs that submit. Visual tour: `e2e/visual/student.tour.ts`, `snap.ts`, `states.md` and `states/student.md`.
- Unit tests sit in `T/__tests__/` and beside the shared components.

## Decisions that shaped it

- **Stage 6 was built on stage 5's branch.** The owner chose to rebase onto the finished stage 5 branch and build the rest, instead of waiting for stage 5 to land on main; once stage 5 landed, stage 6 was rebased onto main.
- **Code box font.** The owner chose JetBrains Mono on that box only, because Geist Mono has no Vietnamese letters.
- **Tab indents.** The owner chose Tab inserting an indent, with Escape then Tab leaving the box, over Tab moving focus.
- **The check warns about unsaved answers.** The owner chose a "Not saved" group, including answers edited and not saved again, over keeping the silent rule or auto-saving at hand-in.
- **Written answers stay trimmed on save.** The owner kept today's rule.
- **Photo edit replaces all photos** and says so, because keeping old ones would need server work.
- **Practice reveal hides while editing**, so the student cannot copy the right answer into a retry.
- **A blank question shows the explanation only**, never the model answer; a skipped choice question shows "No answer — 0" with no correct option marked.
- **Diff style falls back to the model answer** when the grader wrote no solution, as plain style does.
- **Explanations come with the graded result**, not on the waiting page.
- **Top-bar variable on one wrapper.** The student layout declares it on a new wrapper div instead of `:root` (which would reach teacher pages) or making the top bar read it.
- **Badges move into the bar.** The owner chose "Submitted — waiting for grades" and "Graded" in the pinned bar with the header badge hidden while the bar shows it, and the score card under the bar.
- **Score card type line.** The owner chose "N of M correct" for single choice and "N of M full marks, K partly right" for the other types.
- **Phone result strip.** The score card comes first, the strip pins with score and boxes, the result row stays in the card, and the strip caps at 3 rows and scrolls inside.
- **Phone waiting page** uses the same pinned strip without a score or Back to course; a handed-in practice test shows no bar.
- **Plain picks before release.** The owner chose no right or wrong colour on the waiting page, and the options carry no correctness in page data.
- **Hidden title, not removed.** The duplicate header title is visually hidden so the page keeps its h1.
- **Results only under the gate.** Per-question results are computed only with released grades, no open redo and a non-null average; a grade wins over a missing answer.
- **Practice hides the bars.** The owner chose to hide the result bar, score card and per-question score badges on any practice test, even one graded before the switch, and to start the ring on question 1 on handed-in pages too short to scroll.
- **Phone diff title.** The phone diff draws only "Your answer"; the owner confirmed keeping it as built.
- **Tour clock.** The owner asked for the visual tour's frozen clock to be fixed in this branch as one extra commit, so the countdown and saved-answer screens are captured.
- **One commit per behavior.** Later fixes fold into the owning commit.
- **Redo notice words.** Stage 5's redo notice names no buttons; it says the goal ("Change any answer, then hand the test in again.", "Finish your answers, then hand the test in.", "You get the full time limit again.").
- **Mutation passes on.** The first pass aimed at the answer-key gates, then the check lists and flag clearing; the second at the score gates. The owner asked for tests for each gap and accepted the equivalent mutants.

## Accepted limits

- **Old flags can show on a redo.** If the test was handed in elsewhere first (another device, or by the server on expiry) and a redo starts before the student reopens the page here, the old flags reappear. The student can unflag; adding the attempt to the key was judged not worth the extra data.
- **Two open tabs can overwrite each other's flags.** The flag store has no live tab sync, so the last tab to write wins.
- **Plain style can show the same text twice** when the student's answer equals the model answer: once as the answer, once as the correct answer.
- **Title squeeze at 320px.** With both the Practice and "Redo requested" badges the test title in the bar gets squeezed on a 320px screen.
- **Decimal per-question grades show unrounded on the boxes and in their names** while the total score is whole.
- **Resize jump offset.** In a rare resize case the jump offset can lag the bar's new height until the next measure.

## Commits

On top of stage 5's tip `a0f601f6` on main, in build order. Each review and quality fix sits in the commit of the behavior it belongs to, except these that sit in a later behavior's commit because that behavior rewrote the same files: the stale-refusal fix, the two-flagged-questions test and the fix that makes a hand-in test wait for the hand-in are in commit 14, the long-text wrap on graded cards is in commit 15, the clipped-ring fix on the phone strip is in commit 21 (so commit 20 alone still clips the ring), the score card swatches, the phone waiting gap and the short-page ring fixes are in commit 23, and the jump-offset comment is in commit 2.

- 1 `466fe4ef` pinned bar
- 2 `aa6bb13a` current-box ring
- 3 `0c5dadc6` Submit answer, Edit answer, Cancel
- 4 `610297f0` flag on the card
- 5 `0a48e9db` flags on this device
- 6 `2cf26bf6` submit check
- 7 `f77b3bae` graded result card
- 8 `a83f89fa` answer next to the correct answer
- 9 `0a30a3ab` blank question explanation
- 10 `bc509800` practice reveal
- 11 `6f6fade8` phone Questions sheet
- 12 `5f899870` code box
- 13 `9c2d15d5` photo answers
- 14 `40c97665` phone submit check
- 15 `8715146b` phone graded stack
- extra `0a51c57b` the visual tour freezes its clock near the real date, so a timed drill no longer hands itself in on load
- 16 `a44bdfc6` bar under the top bar
- 17 `8e092440` flag tip on the start page
- 18 `421876ad` graded result bar
- 19 `6c54b91d` score card
- 20 `6adfc207` phone graded card and pinned strip
- 21 `e5d6c407` waiting bar
- 22 `d88ac088` "Redo requested" badge
- 23 `e2921edb` one title on screen
- 24 `54f650cb` plain picks on the waiting page
- last, this spec's docs commit (`docs(stage-6): living spec ...`), at the tip of the branch

## Verification

- Test level: vitest on a real local MongoDB for the server pages, and Playwright e2e against a real Next dev server with a dead outbound proxy, so a missing mock can never reach a real AI call.
- E2E runs used port 3046, database `lms_e2e_stage6` and dist folder `tmp/next-e2e-stage6`.
- Final check for behaviors 16-24: `tsc --noEmit` passes on each of the 26 commits; vitest 406 of 406 passed; e2e 134 of 134 passed across 18 specs (including auth setup); biome clean; the visual tour was reviewed, including 320px, and stage 5's own mobile "name menu open in the top bar" step still fails (stage 5 top bar, outside stage 6).
- Earlier final check on behaviors 1-15 (before the rebase): `tsc --noEmit` on each of the 16 commits; vitest 159 tests; e2e 93 of 93 across 13 specs; the student tour passed 32 of 32 on desktop (1280x720) and phone (375x812).
- Review: all 15 behaviors judged valid against the plan; an adversarial pass found no breaks and a few silent misbehaviors. Four were fixed (stale photo picks on Edit, Shift+Tab on a multi-line selection, long unbroken feedback text on phones, a stale refusal message in the check) and the three in [Accepted limits](#accepted-limits) were kept.
- Mutation pass 1 (answer-key gates, check lists, flag clearing): 24 mutants run, 19 caught at first; 3 gaps (extra wrong pick on a practice multi-select, a written answer equal to the model answer in diff style, two flagged questions with one unanswered) each got a test, after which 22 are caught; 2 are equivalent.
- Review pass 2 (behaviors 16-24): every finding was valid, no answer or score leak, no breaks. The owner's fixes are in the behavior commits; the three limits added under [Accepted limits](#accepted-limits) were kept.
- Mutation pass 2 (score gates): 20 mutants run, 16 caught at first; 2 tests were added (score rounds half up, an all-answered waiting legend has no "Left blank"), after which 17 are caught and 3 are equivalent. One of the equivalent ones is the page's own rounding step, because the shared average is already rounded; its test still pins 67 end to end.
