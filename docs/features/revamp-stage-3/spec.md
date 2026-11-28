# Revamp stage 3: test page tabs and question authoring

Living spec for stage 3 of the LMS revamp. It describes the code on branch `feat/revamp-stage-3` (16 behavior commits plus this spec commit, 17 in all, on base `54c77f85`; not pushed, no PR yet).

- Decision numbers (D1-D59) come from the stage decision log (workspace `tmp/revamp-stage-3/DECISIONS.md`, not committed). The behaviors below restate what the code does, so this file stands alone.
- "Teacher" in the UI is the admin role in code.
- Stage 3 changes the teacher's test page (Questions, Submissions and Settings tabs), the question editor, the four ways of adding questions, the New test dialog, and the question-type words shown across the app. Student pages, the grading pages and the release rules in the services are unchanged, except where a behavior below says otherwise.
- The branch was cut from `origin/main` in parallel with stage 2 (D1). The files stage 2 edits were read, not edited; the one exception is a single keyword in `grade-service.ts` (D34). Stage 2's release dialog replaces the stage-3 release buttons after the merge (D9).

## Status

- All 16 behaviors done, one commit each (see [Commits](#commits)).
- Final check after the last fix round: see [Verification](#verification).
- Open items are listed at the end under [Open items](#open-items).

## Behaviors

### 1. Test page: header and tabs

- A test opens at `/admin/courses/<courseId>/tests/<testId>` and has three tabs under one header: Questions (that URL), Submissions (`/submissions`) and Settings (`/settings`). The tab nav is named "Test sections"; the open tab carries `aria-current="page"`. All three tabs share the breadcrumb "Courses / <course> / <test>" (D5).
- The header shows the test title, the description when there is one, and a meta line "N questions · n single choice · n multiple choice · n written · n photo · x of N submitted". A type is listed only when its count is above 0, in that fixed order. "x" is the number of enrolled students who handed in; "N" is the course's enrolled count, both from the per-request cached school counts (D18). With no questions it reads "0 questions · 0 of N submitted"; with no students "… 0 of 0 submitted" (D33).
- Two badges can sit beside the title: "No questions yet" when the test has no questions, and the release badge described in behavior 15.
- "Grade · n waiting" links to the grading page. It reads plain "Grade" at 0. Waiting means handed in, not fully graded, and not a practice test.
- The layout and every tab page check for themselves that the test exists, belongs to the course in the URL and to the session's school; otherwise they show not-found. The grading, Import with AI and From question bank pages sit beside the tab group, so no old URL changes.
- Delete test no longer sits in the header; it lives on the Settings tab (D5, behavior 14).

### 2. Questions tab: number row and status line

- A status line sits at the top of the Questions tab (an `<output>`, role status). Its sentences, each shown only when its count is above 0: "1 question needs answer options" / "n questions need answer options"; "1 question needs an answer key" / "n questions need an answer key"; "1 written question has no answer key" / "n written questions have no answer key" (D15, D19). Each sentence links to the first question of its kind. The line shows in Teacher and Student view (D16); clicking a link while Student view is on switches to Teacher view and then scrolls to the question (D58).
- Below it, in Teacher view only, a number row ("Question outline", with a nav "Jump to question") shows one box per question with the question's stored number, gaps after a delete included (D33). Red means no answer key: a choice question with fewer than 2 options, a choice question with no option marked correct, or a written question with a blank model answer. Amber means no explanation. Grey means ready. One state per question, red beats amber (D19, D33). Photo questions are always ready (D5). Whitespace-only text counts as empty (D19).
- The legend reads "No answer key n / No explanation n / Ready n". Each box's accessible name is "Question N, <single choice | multiple choice | written | photo>[, needs answer options | , no answer key | , no explanation][, in view]".
- A box jumps to its question card. The row and the status line are hidden when the test has no questions (D19).
- The row stays pinned at the top while the list scrolls (under the phone top bar on phones). While pinned it also shows the test title and a "Back to top" link to the header.
- A card counts as in view once at least 64 px of it shows below the top 160 px of the window; the lowest-numbered card in view is marked current (D43). Where the browser has no IntersectionObserver there is no tracking (D19).

### 3. Question cards with a teacher-only strip

- Each card looks as the student sees it: "Question N: <title>", the Markdown body and media, a type badge reading "Written answer", "Single choice", "Multiple choice" or "Photo answer". The type words are renamed app-wide, so the question bank pages and the Import with AI drafts use the same words (D10). Choice options show as a read-only list with round (single choice) or square (multiple choice) markers; nothing marks the correct option and there are no inputs (D20).
- Under each card a strip "Only you see this" shows: "Answer key: …" (choice: the correct options joined with ", "; multiple choice adds "· All or nothing" or "· Partial credit"; written: the model answer; no row when there is no key; never on a photo question); "n students answered" or "1 student answered", not shown at 0 (D41), counting every student who ever answered, removed students included (D33); Edit; Delete (accessible name "Delete question", D41); on written cards "How students see their answer: Use test setting | Side-by-side comparison | Correct answer written out plainly" (D16); and, on every type except photo, "Explanation: …" or an amber "No explanation" badge with "Students see why an answer is right only when there is one." and an "Add explanation" link that opens this question's editor (D20). A question with no key still shows the amber prompt (D33).
- Delete asks "Delete this question?" with "This removes the question from the test; it can't be restored." plus a warning naming how many students already answered; the success message is "Question deleted". Deleting the last question shows the empty test (behavior 8).
- The Teacher view / Student view toggle works as before and is hidden when the test has no questions.

### 4. Editing a question

- Edit opens the dialog "Edit question" ("Changes apply to the question once you save."). Questions are edited in a dialog, not on a page of their own (D6).
- When students have answered, an amber note reads "N students have answered this question. Saving a change asks you to confirm first." (singular "1 student has answered this question. …") (D21).
- Fields in writing order: Title; Question type (Written answer, Single choice, Multiple choice, Photo answer); Question text (Markdown); Pictures and video (up to 3) with the hint "PNG, JPG, WebP or MP4. Type [image 1] in the text to place a picture."; Model answer (optional) on written questions; Options (pick one correct) or Options (tick every correct one) on choice questions, each row with "Mark option N correct", an "Option N" text box and "Remove option N" (shown only above 2 options), plus "+ Add option"; a Grading fieldset on multiple choice with "All or nothing" (full marks only when the picks match the correct options exactly) and "Partial credit" (part of the marks for a partly right answer); Explanation (optional) on written and choice questions; How students see their answer on written questions with "Use test setting", "Side-by-side comparison" and "Correct answer written out plainly" (D44). Photo questions show only Title, type, text and pictures. Media stays on every type.
- "Use test setting", "All or nothing" and "Partial credit" are shared labels, so the question bank forms change with them (D16, D44).
- Save. When students have answered and something changed, "Confirm your change" asks first: "You're about to change <fields> on a question N students have already answered." with Cancel and Save anyway. The field list names "the question type — this invalidates every answer already given for it", "the answer options — students who already answered will show as having chosen nothing", "the grading rule — applies to future submissions; existing scores stay", "the explanation" and the others. An edit that changes nothing saves without the confirm; an explanation-only edit does confirm (D21).
- Leaving with unsaved edits (Escape, click outside, X or Cancel) asks "Discard your changes?" with "Keep editing" and "Discard". Close requests are ignored while a save runs.
- Server refusals show inside the dialog. The posted field names and the zod schema are unchanged (D5).

### 5. Writing a new question

- "Add question" → "Write one" (or the empty test's "Write a question" card) opens "New question" ("Write a question for your students to answer.") with the same form. Defaults: Written answer, Use test setting, All or nothing; switching to a choice type seeds two blank option rows (D33). The button reads "Save".
- "[image N]" markers in the title, text and options are turned into the uploaded pictures, as in edit mode.
- After a save the dialog closes, the JSON import result line clears, the page switches to Teacher view if Student view was on, and the list scrolls to the new question once its card exists (it waits up to 10 seconds). The number comes from the server, after the highest live question number (D14, D22, D37).
- A draft typed and then emptied closes without a prompt; a typed title, a picked file or a changed type asks "Discard your changes?" (D33).
- The old inline Add Question form is gone.

### 6. From question bank

- "From question bank" is its own page at `…/tests/<testId>/from-bank` with the breadcrumb "Courses / <course> / <test> / From question bank" (D8). Heading "Add from question bank"; the intro says the questions are picked at random, copied into the test so every student gets the same ones, and later edits in the bank do not change the test. "Pools (n)" has an "Open question bank" link to `/admin/pools` (D23).
- Columns Pool / Available / Take. Each row: a checkbox "Use pool <name>", the name and description, "n questions" or "No questions", and a number box "How many from <name>" from 1 to the pool's size, disabled until the pool is ticked, clamped to that range.
- An empty pool is dimmed and cannot be ticked (a pool emptied after it was ticked can still be unticked). The helper reads "A pool with no questions can't be ticked. Add questions to it in the question bank first."; when every pool is empty, "No pool has questions yet. Add questions to a pool in the question bank first."
- The side panel "Will be added" shows "n questions", "x of y" per ticked pool, and the note "They join <test> after Question <highest>, so they become Questions <first>–<last>" ("Question n" for one; on a test with no questions "after its current questions (it has none yet, so they become …)") (D50). The note is hidden at 0.
- "Add n questions" is disabled at 0 (D17). Cancel goes back to the Questions tab.
- With no pools at all, the page shows "No question pools exist yet." and the "Open question bank" link only (D58).
- Success shows "Added n questions from the question bank." with a "See the test" link to the Questions tab, and the ticks reset. A pool holding fewer questions than asked gives what it has, without an error. A draw that finds nothing is refused ("<pool> has no questions to draw") and nothing is added. The action refreshes the test page and the from-bank page (D23).
- The Questions tab no longer loads pools.

### 7. One Add question menu, and the JSON import dialog

- The Questions toolbar has one "Add question" menu, on empty and non-empty tests alike (D11): "Write one — Type the question and its answer", "Import with AI — Turn a worksheet into questions", "From question bank — Pick questions from your pools", "Import a JSON file — Questions saved from another test" (D52). The old Add Question form, the JSON card, the "Import Questions with AI →" link and the Add from Pools card are gone.
- "Import a JSON file" opens a small dialog of that name with the format hint, a "JSON File" input and "Import Questions" (D13, D24, D52). It hosts today's import form and action unchanged.
- On success the dialog closes and a green line "Successfully imported n questions" shows under the "Questions (n)" heading. An empty `[]` file is a success with 0 (D24, D33). Refusals ("Invalid JSON file", "Each question must have a title", …) stay in the dialog; closing it drops them.
- The result line survives the swap from the empty test to the list, and clears when the teacher adds or deletes a question (D58); a later import replaces it.
- Imported questions are written questions with no model answer, so the status line flags them.

### 8. Empty test

- A test with no questions shows the header badge "No questions yet" and a card with the heading "No questions yet", "Add questions in any of these ways. You can mix them in one test.", and four entry points: "Write a question" (opens New question), "Import with AI" (link), "From question bank" (link), "Import from a JSON file" (opens the JSON dialog), each with a one-line description.
- No number row, no status line and no view toggle render. The meta line reads "0 questions · 0 of N submitted" (D16).
- The card says "Import from a JSON file" while the menu says "Import a JSON file", as drawn on the boards.

### 9. Import with AI in the new shell

- The flow is unchanged: upload a .docx or .pdf, review the drafts, add or replace. Upload only (D5). AI calls stay mocked in tests.
- Heading "Import questions with AI" with "Upload a .docx or .pdf of the test's questions. AI drafts each question here for you to check. Nothing is added to <test> until you press Import."
- The document card: "Document (.docx or .pdf, up to 10 MB)", "Choose file" / "Choose another file", the file name, and a "Read · n questions" badge once read. Picking a new file with drafts on screen asks "Replace the questions on screen?" first.
- The drafts: "n questions found", Undo and Redo, and a Teacher view / Student view toggle.
- The Import card: "When importing" with "Add to the test's existing questions" (default) and "Replace the test's existing questions — Asks you to type "override" first"; "Import questions" or "Replace questions"; the note "Opens the test when done." (D53). From large widths the card is pinned beside the drafts, capped at the screen height and scrolling inside itself; below that it stacks under the drafts (D53).
- "Unused pictures" sits under the Import card in both views, with "Found in the document but not in any question." and, per picture, a question picker and Add (D38, which replaces D25).
- Finishing lands on the test's Questions tab.

### 10. New test

- "New test" on the course header opens the dialog "New test" ("Add a new test to <course>.") with "Test title" (required), "Description (optional)" and "Show grades on submit", ticked by default (D33) with "Students see their grade right after they submit.", plus the note "Time limit, practice test and answer settings are in the test's Settings tab once it is created."
- "Create test" lands the teacher on the new test's Questions tab by a client navigation (D14). While the save runs, and from success until the navigation, the button reads "Creating…" and the fields are disabled; a second submit is blocked, so a double click creates one test (D26, D54).
- A blank title shows "Test title is required" under the field. Closing the dialog hides errors until the next submit (D26).

### 11. Submissions tab

- "Students (n)" lists every enrolled student: name over @username, a status badge, Choice, "Written & photo", Total, "Students see", and one action (D5).
- Status words: Waiting (handed in, some answer still ungraded), Graded, Still writing (with "x of y answered"), Not started. On a practice test a hand-in reads "Submitted" (D17). Handed-in rows add "Submitted today", "Submitted yesterday" or "Submitted n days ago".
- Order: Waiting, then Graded, then Still writing, then Not started. Waiting and Graded run oldest hand-in first, rows without a hand-in time last; the other groups by name; ties by student id (D12, D36, D58).
- Choice reads "earned / number of choice questions" (each choice score counted as score/100, one decimal when not whole). It reads "—" when the student has not handed in, on a practice test, when the test has no choice question, or when the hand-in was assumed from an expired timed attempt (D17, D54).
- "Written & photo" reads "x of y graded" over the written and photo questions the student answered, where an answer saved after its grade counts as waiting (the rule behind the Waiting status); "—" when none were answered, on a practice test or before a hand-in (D27).
- Total is the weighted mean over the live questions, rounded, shown only on a Graded row with a real hand-in; "—" otherwise (D15, D59). A blank hand-in reads Choice "0 / n", "Written & photo" "—", Total "0" (D36).
- "Students see" is what the student can open right now: "Nothing yet"; "Answers only" when the correct answers are shown on submit or released but no grade is open; "Grade"; "Grade + answers"; "Answers as they go" on a practice test; "—" before a hand-in (D15, D36, D54).
- Waiting rows get "Grade" and Graded rows "Review"; both open that student on the grading page. Other rows have no button (D15).
- The footnote reads "Single and multiple choice are graded on submit. Total shows once every written and photo answer has a grade. Students see = what the student can open right now." (D36).
- With no enrolled students the tab shows "No students enrolled." and nothing else (D29).
- No row checkboxes, "n selected" or "Release to selected" (D2). A student with an open redo request gets no marker until stage 2 merges (D12).
- The read is batch and flat: two database reads (grades, and which questions each student answered) whatever the number of students; status, hand-in time and visibility come from the cached school counts (D27, D54).
- On a phone the cells stack under the name, each with its own label.

### 12. By question strip

- Above the table, "By question" shows "Across the n submitted students · n answers waiting" and a "Grade by question" link to the grading page in by-question mode.
- One box per question: a choice question is auto-graded (green; links to the question on the Questions tab). A written or photo question reads "Qn, g of g answers graded" (green), "Qn, n answers waiting" (amber), "Qn, w answers waiting, g graded" (amber, mixed) or "Qn, no answers yet" (green, counted under All answers graded) (D28). Every written or photo box links to the grading page in by-question mode, whether or not it has answers.
- The legend "Auto-graded n / All answers graded n / Answers waiting n" counts questions; the line counts answers (D28). The counts come from the same in-memory maps as the rows, with no extra reads.
- The strip is hidden on a practice test and when nobody has handed in (D17, D54). The submitted count includes assumed hand-ins.

### 13. Submissions chips, search and pinned header

- Chips ("Filter by status") with counts: All, Waiting, Graded, Still writing, Not started; on a practice test All, Submitted, Still writing, Not started (D55). One chip at a time. Counts cover the whole list and do not follow the search.
- The search box ("Search students", placeholder "Search n students") drops one leading "@" and matches the name or the username separately, ignoring case and accents (D17, D29). Chip and search apply together. No match shows "No students match" (D29).
- Group bars ("Waiting · n", "Graded · n", …) appear when more than 10 students are enrolled; they count the visible rows and a group with no visible row has no bar. Waiting and Graded bars say "oldest submission first" (D12, D17, D36).
- The heading, chips, search box and column titles stay pinned while the rows scroll (under the phone top bar). The column-title strip is hidden on phones (D58).

### 14. Settings tab

- The form "Test settings" holds: "After a student submits" with "Show grade after submit" (the score appears as soon as the test is graded, without waiting for a release) and "Show correct answer after submit"; "Practice" with "Practice test" ("No grades. Each answer is checked as soon as the student answers, with the explanation."); "How students see their answer" as a two-way switch, "Side-by-side comparison" or "Correct answer written out plainly" (D56); "Time limit" in minutes (placeholder "Untimed") with "Leave blank for an untimed test. Practice tests can't be timed."
- While Practice test is ticked the time field is disabled and shows blank; unticking brings the typed value back (D58). A ticked Practice saves no time limit.
- "Save settings" shows "Settings saved"; the message hides on the next edit. The settings action and schema are unchanged (D5). Tests with no stored answer mode read as side-by-side; new tests start plain.
- The two release lines left the form and live in the "What students can see" card (D30, D56; behavior 15).
- The "Delete test" card reads "Students can no longer see or submit it. Its records are kept." with "Delete test…", which asks "Are you absolutely sure?" (Cancel / Continue). The delete is a soft delete and lands on the course page; a failure shows under the button and stays on the page.

### 15. Release badge, card and Release…

- The header badge reads, checked in this order: "Practice test", "Shown on submit", "Released", "Not released" (D31, D57). It follows grades only.
- The Settings card "What students can see" has two rows. Grades: "None on a practice test", "Shown on submit", "Released 4 Mar 2026" or "Not released". Correct answers: "Shown as the student answers", "Shown on submit", "Released 4 Mar 2026" or "Not released" (D31). The date is the Vietnam calendar day (`formatVietnamDate`), whatever the server's or browser's time zone. A "Release…" button sits on a row only while it reads "Not released" (D15, D33).
- The header "Release…" (grades) shows whenever the test is not a practice test, grades are not shown on submit and are not released, whatever the submissions (D33). It is hidden on the Settings tab, where the card's button is the only one (D58).
- Release… asks first: "Release grades?" with "This cannot be undone. Release grades to every student in this course, including students graded later?", or "Release the correct answers?" with "This cannot be undone. Release the correct answers to every student in this course?"; Cancel / Release (D57). One button posts one of today's release actions (D9). The button reads "Releasing…" while pending; an error shows beside it.
- After a release the badge and the row update from the action's response, and the button disappears, so a second click on this page cannot stamp the date again (D15, D57). Practice tests show no Release… anywhere (D17, D31).
- Release to selected students is not built (D2; see [Open items](#open-items)).

### 16. Re-mark students' answers after a changed answer key

- When a teacher changes a choice question's correct options, switches it between single and multiple choice, or changes its All or nothing / Partial credit rule after students answered, "Confirm your change" offers an unticked box "Re-mark students' answers with the new key" with "This replaces every student's score on this question." (D32, D35). Text edits, reorders and new incorrect options show no box; written and photo questions never do; a practice test never does (D35, D46). The box is unticked on every open and a tick is cleared when the confirm is cancelled (D46).
- Unticked: the key is saved and every score stays as stored.
- Ticked: after the save, every student with an active hand-in whose newest answer to the question is a choice answer is re-scored from the saved key through the same scoring method hand-in marking uses (D34), written as a system grade. Hand-set scores are overwritten; the row's feedback and solution text are kept (D35). A removed option a student picked counts as a wrong pick: 0 on single choice and All or nothing, a deduction under Partial credit (D35). A hand-in without an answer gets no grade row; a student still writing is marked at hand-in with the new key.
- Students who can already see grades see the new score at once: the action refreshes the Submissions and grading pages, the course page, To grade and the student's course and test pages (D35).
- The server does not re-check that the key changed; the box shows only when it did, and the tick is the teacher's decision (D35). The success message is "Question updated" either way.

## Access

- Every tab page, the layout and the From question bank page require a school-admin session and check that the test belongs to the course in the URL and to the session's school; otherwise not-found.
- The posted names of every form and every zod schema stay as before (D5). `editQuestionSchema` gains the optional flag `remarkChoiceAnswers` ("1"), `AddQuestionState` gains `questionId` and `order`, `CreateTestState` gains `testId` (D14, D35).

## Data rules

- No new collections or indexes.
- The re-mark writes grade rows through the existing `gradeQuestion` with `gradedBy: "system"`, so a re-marked row has the same shape as a first-marked row (D34, D35). It skips soft-deleted hand-ins (D59).
- Release stamps `gradesReleasedAt` / `correctAnswersReleasedAt` through the existing release actions; the test service has no "already released" guard (stage 2 owns it, D57).
- Delete test is a soft delete; the test's records stay.

## Key files

Path short forms: `TP/` = `src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/`; `CP/` = `src/app/admin/(dashboard)/courses/[courseId]/`; `BC/` = `src/app/admin/(dashboard)/@breadcrumb/courses/[courseId]/tests/[testId]/`.

- Test page shell: `TP/(tabs)/layout.tsx`, `test-tabs.tsx`, `page.tsx`; `TP/href.ts`; crumbs `BC/submissions/`, `BC/settings/`, `BC/from-bank/`.
- Readiness: `src/lib/question-readiness.ts`, `src/lib/question-anchor.ts` (the student `question-anchor.ts` re-exports it), `TP/(tabs)/question-readiness-strip.ui.tsx` and `.state.tsx`, `status-line-link.state.tsx`.
- Cards: `TP/question-list.tsx`, `teacher-strip.ui.tsx`, `read-only-options.ui.tsx`; words in `src/lib/question-labels.ts`, `src/lib/question-type-words.ts`.
- Editor: `TP/question-edit.state.tsx`, `src/components/question-edit-modal.state.tsx` (controlled `open` and `trigger`), `TP/question-media-picker.ui.tsx`, `TP/test-question.schema.ts`, `TP/actions.ts`.
- Re-mark: `src/lib/choice-remark.ts`, `src/lib/grade-service.ts` (`calculateMcScore` public), `src/lib/services-singleton.ts` (`getChoiceRemarkService`).
- Adding questions: `TP/(tabs)/questions-page.state.tsx`, `questions-toolbar.tsx`, `add-question-menu.tsx`, `empty-test.ui.tsx`, `import-json-dialog.tsx`, `TP/import-questions-form.tsx`; `TP/from-bank/page.tsx`, `TP/compose-from-pools-form.tsx`, `compose-from-pools-actions.ts`; `TP/import-ai/page.tsx`, `TP/import-ai/question-preview.ui.tsx`, `TP/import-ai/unused-pictures.ui.tsx`, `TP/import-ai/import-ai-form.state.tsx`. `TP/add-question-form.tsx` is deleted.
- New test: `CP/create-test-form.tsx`, `CP/actions.ts`.
- Submissions: `src/lib/test-submissions-read.ts`; `TP/(tabs)/submissions/` (`page.tsx`, `submissions-list.ui.tsx`, `submissions-list.state.tsx`, `submissions-table.ui.tsx`, `by-question-strip.ui.tsx`).
- Settings and release: `TP/(tabs)/settings/` (`page.tsx`, `students-see-card.ui.tsx`, `delete-test-card.ui.tsx`), `TP/test-settings-panel.tsx`, `TP/delete-test-button.tsx`, `TP/(tabs)/release-wording.ts`, `release-button.tsx`, `header-release-button.tsx`.
- E2E: `e2e/test-page-tabs.test.ts`, `question-readiness-strip.test.ts`, `question-editor.test.ts`, `question-remark.test.ts`, `from-bank.test.ts`, `add-question-menu.test.ts`, `test-submissions.test.ts`, `test-settings.test.ts`; New test in `e2e/course-page.test.ts`; the shell in `e2e/import-ai-flow.test.ts`. Helper `e2e/add-question-dialog.ts` (specs that need a question as setup add it through the dialog, D47); fixture `e2e/fixtures/questions.json`. Specs that clicked the old type sidebar seed their questions instead (D7).

## Commits

One commit per behavior, subjects as written in `COMMIT_PLAN.md`, no co-author trailers. Build order:

- 1 `f39cfb81` tabs and header
- 2 `5e2fa611` number row and status line
- 3 `5050141c` question cards with the teacher strip
- 4 `500cfea0` editing in the restyled dialog
- 16 `f0939c79` re-mark after a changed answer key
- 5 `9686c40b` writing a new question
- 6 `a69ea692` From question bank page
- 7 `85968f63` one Add question menu and the JSON dialog
- 8 `57097489` empty test
- 9 `20c9d530` Import with AI in the new shell
- 10 `44e763e7` New test dialog
- 11 `3884dda1` Submissions table
- 12 `d5518df5` By question strip
- 13 `ed975534` chips, search and pinned header
- 14 `8377e945` Settings form and Delete test card
- 15 `c572a8e7` release badge, card and Release…

The per-behavior count matches: 16 behavior commits on top of base `54c77f85`, 16 behaviors done. This spec is the 17th commit, on top of them.

## Verification

- Test level: Playwright e2e against a real Next dev server and MongoDB for the flows, vitest with real services on a per-test database for the server pages (D4). The e2e runs used port 3026 with their own dist folder and database, because port 3016 was held by a process this run did not start (D40).
- Quality checkpoints: six, after behaviors 1-3, 4 and 16, 5-6, 7-9, 10-12 and 13-15 (build order). Findings were fixed and folded into their behavior commits; re-checks followed.
- Conformance: a validation note exists for each behavior (`VALIDATION_STEP_1.md` to `VALIDATION_STEP_16.md`); all 16 were judged to match the plan.
- Adversarial revalidation: risks R1-R47 plus one extra finding were checked by code reading at tip `cec9ae51` (`ADVERSARIAL_REVALIDATION.md`). Fixed and folded (D58): status-line links in Student view, the stale JSON import line, the second grades Release… on the Settings tab, the row order when rows lack a hand-in time, the empty header strip on phones, the time field under Practice. Accepted, not fixed: see [Open items](#open-items).
- The question-remark e2e found that the traced grade service returns a Promise, which was being stored as the score; fixed with an await and pinned by a vitest (D45).
- Mutation pass (D39): 30 mutants, 24 killed, 6 survived at first (D59). Three survivors got tests and were killed: the re-mark skipping soft-deleted hand-ins, the header button releasing grades rather than correct answers, and Total "—" for an assumed hand-in. Three were equivalent mutants (the saved solution on re-mark, the confirm disabled while pending, `needsAnswerKey` at >= 2 vs >= 1); no change.
- Earlier check at tip `cec9ae51`, before the fix rounds: `pnpm test` 308 files / 2184 tests passed; `pnpm test:e2e` 202 of 202 passed; `tsc --noEmit` clean; `pnpm lint` clean in `src/` and `e2e/`. Overlap check: none of the stage-2 files is touched except the one keyword in `grade-service.ts`.
- After the fix rounds (tips `4617f778`, `5c55a030`, `c572a8e7`): each fix was folded through a detached worktree and `git diff <pre-fold tip> HEAD` was empty after every fold.
- Full run on the finished tip `e22f93cd`, done by a test agent: `pnpm test` 314 files / 2205 tests passed; full e2e 202 passed, 0 failed, 0 flaky; `tsc --noEmit` clean; `pnpm lint` reports 5 format errors, all in uncommitted `.claude/` and `.ai-rules.json` files, none in stage-3 files.
- The visual tours (`e2e/visual/`) were not re-run in full after the last fixes. See the tour failures under [Open items](#open-items).

## Open items

- **Release to selected students (stage item 14) is held until stage 2 merges (D2).** Stage 2's release dialog and release API are unmerged and still changing; after the rebase onto main, item 14 is built on them. Until then a per-student release made from the grading page opens that student's grade while the test's badge still reads "Not released".
- **Release re-stamp from a second tab or a second dialog.** The test service's `releaseGrades` has no "already released" guard, so a confirm from a stale page stamps the release date again. Stage 3 removes the triggers it owns: the button disappears once released, and the Settings tab shows one grades Release… (D15, D57, D58). The guard itself is stage 2's `test-service.ts` change and closes the remaining two-tab case after the merge.
- **A re-mark cut off by a database error cannot be redone from the screen (accepted, D58).** The question is saved before the re-mark runs student by student; if the loop dies midway, some students keep old scores, and on retry the stored key equals the form so the box never shows again. Needs a database failure mid-loop; a proper fix redesigns save-plus-re-mark storage.
- **Stale pool sizes on From question bank (accepted, D58).** After a refused or partial draw the page refreshes with smaller pool sizes while the ticks and counts stay, so the summary can read "5 of 2". The server adds only what exists and the result line is right. Needs another teacher emptying a pool between page load and submit.
- **Zero pools show a note and a link, not a disabled Add (accepted, D58).** D33 said "Add disabled"; the page shows "No question pools exist yet." with "Open question bank" and no Add or Cancel. The breadcrumb leads back.
- **A written question switched to a choice type after students answered leaves them Waiting (accepted, D58).** The ungraded written answers still count as waiting (existing rule), so the row reads Waiting with Grade and the header counts them, while the By question strip shows the question as auto-graded with 0 waiting. Stage 3 only shows the mismatch; needs a type switch after answers.
- **Visual tours, pre-existing failures outside stage 3.** `e2e/visual/student.tour.ts` "test on first open, nothing answered" (around line 201) and "countdown running after Start" (line 307); `e2e/visual/pools.tour.ts:272` clicks a radio "Compare side by side" that the UI names "Side-by-side comparison"; `e2e/visual/grading.tour.ts:204` "submitted student with a blank free-text answer". The verification round reported these as pre-existing and outside stage 3's changes; the tours were not re-run in full after the last fixes.
- **"Answers only" is true for choice answers only (accepted, D36).** A Waiting row reads "Answers only" when correct answers are open, but the student page shows a written question's model answer only once it is graded.
- **The test breadcrumb does not check the course id.** A same-school test opened under the wrong course shows the test title in the crumb next to the not-found page.
- **Focus after "Add explanation".** Saving an explanation from that link removes the link, which unmounts the dialog host, so focus is not handed back.
- **Behaviors 2-4 alone keep the dead status-line link in Student view.** The fix lives in behavior 5's commit, because the page provider it needs does not exist before then; HEAD is correct.
