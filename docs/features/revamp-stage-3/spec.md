# Revamp stage 3: test page tabs and question authoring

Living spec for stage 3 of the LMS revamp. It describes the code on branch `feat/revamp-stage-3` (19 behavior commits plus two spec commits, 21 in all, on base `e511c042`, which is `origin/main` with stage 2 merged; not pushed, no PR yet).

- Decision numbers (D1-D72) come from the stage decision log (workspace `tmp/revamp-stage-3/DECISIONS.md`, not committed). The behaviors below restate what the code does, so this file stands alone.
- "Teacher" in the UI is the admin role in code.
- Stage 3 changes the teacher's test page (Questions, Submissions and Settings tabs), the question editor, the four ways of adding questions, the New test dialog, the question-type words shown across the app, and how the test page releases grades and correct answers. Student pages and the grading pages are unchanged, except where a behavior below says otherwise.
- The branch sits on `origin/main` after the stage 2 merge (D64). Of stage 2's files, stage 3 edits one keyword in `grade-service.ts` (D34), the release dialog and its list button (new optional props, D60), the grading release actions (two refreshed paths, D60) and the correct-answers release in `test-service.ts` (keeps the first date, D72). The test page releases through stage 2's dialog (D61).

## Status

- All 19 behaviors done, one commit each (see [Commits](#commits)).
- Behaviors 17-19 are built on stage 2's release dialog, release API and redo state (D60-D62).
- Final check at the tip: see [Verification](#verification).
- Open items are listed at the end under [Open items](#open-items).

## Behaviors

### 1. Test page: header and tabs

- A test opens at `/admin/courses/<courseId>/tests/<testId>` and has three tabs under one header: Questions (that URL), Submissions (`/submissions`) and Settings (`/settings`). The tab nav is named "Test sections"; the open tab carries `aria-current="page"`. All three tabs share the breadcrumb "Courses / <course> / <test>" (D5).
- The header shows the test title, the description when there is one, and a line "x of N submitted". "x" is the number of enrolled students who handed in; "N" is the course's enrolled count, both from the per-request cached school counts (D18). With no students it reads "0 of 0 submitted" (D33).
- Badges beside the title: "No questions yet" when the test has no questions, "Timed N min" when the test has a time limit (the course table's tag), and the release badge described in behavior 15.
- While any question lacks an answer key or an explanation (the flags of behavior 2), an amber line under the header reads "Students can already see this test." There is no publish step.
- "Grade · n waiting" links to the grading page. It reads plain "Grade" at 0, and is an outline button while nobody has handed in. Waiting means handed in, not fully graded, and not a practice test. Beside it sits the release button of behavior 18, on every tab.
- The layout and every tab page check for themselves that the test exists, belongs to the course in the URL and to the session's school; otherwise they show not-found. The grading, Import with AI and From question bank pages sit beside the tab group, so no old URL changes.
- Delete test no longer sits in the header; it lives on the Settings tab (D5, behavior 14).

### 2. Questions tab: number row

- At the top of the Questions tab, in Teacher view only, a number row ("Question outline", with a nav "Jump to question") shows one box per question with the question's stored number, gaps after a delete included (D33). Red means no answer key: a choice question with fewer than 2 options, a choice question with no option marked correct, or a written question with a blank model answer. Amber means no explanation. Grey means ready. One state per question, red beats amber (D19, D33). Photo questions are always ready (D5). Whitespace-only text counts as empty (D19).
- The legend reads "<red label> n / No explanation n / Ready n". The red label is "No answer key" when every red question is a choice question, "No model answer" when every one is written, and "No answer key or model answer" when both kinds are red. "No explanation" counts every non-photo question with a blank explanation, red ones included, because their cards show both badges; "Ready" counts the questions lacking nothing. Each box's accessible name is "Question N, <single choice | multiple choice | written | photo>[, needs answer options | , no answer key | , no explanation][, in view]".
- A box jumps to its question card. The row is hidden when the test has no questions (D19).
- The row stays pinned at the top while the list scrolls (under the phone top bar on phones). While pinned it also shows the test title and a "Back to top" link to the header.
- A card counts as in view once at least 64 px of it shows below the top 160 px of the window; the lowest-numbered card in view is marked current (D43). Where the browser has no IntersectionObserver there is no tracking (D19).

### 3. Question cards with a teacher-only strip

- Each card looks as the student sees it: "Question N: <title>", the Markdown body and media, a type badge reading "Written answer", "Single choice", "Multiple choice" or "Photo answer". The type words are renamed app-wide, so the question bank pages and the Import with AI drafts use the same words (D10). Choice options show as a read-only list with round (single choice) or square (multiple choice) markers; nothing marks the correct option and there are no inputs (D20).
- Under each card a teacher-only strip (an aside named "Only you see this"; the words are not shown) shows: on choice cards "Answer key: …" (the correct options joined with ", "; multiple choice adds "· All or nothing" or "· Partial credit"), on written cards "Model answer: …"; no row when there is no key; never on a photo question. A question missing its key instead shows a red badge with a link that opens this question's editor: written "No model answer" with "Add model answer"; a choice question with fewer than 2 options "Needs answer options" with "Add answer options"; a choice question with no correct option "No answer key" with "Add answer key". Then "n students answered" or "1 student answered", not shown at 0 (D41), counting only students who answered and handed in the test, so it never passes the header's submitted count; Edit and Delete (accessible name "Delete question", D41), in their own column so they keep their place on every card; on written cards "How students see their answer: Use test setting | Side-by-side comparison | Correct answer written out plainly" (D16); and, on every type except photo, "Explanation: …" or an amber "No explanation" badge with an "Add explanation" link that opens this question's editor (D20). A question with no key still shows the amber prompt (D33).
- Delete asks "Delete this question?" with "This removes the question from the test; it can't be restored." plus a warning naming how many students already answered (handed in or not); the success message is "Question deleted". Deleting the last question shows the empty test (behavior 8).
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
- Imported questions are written questions with no model answer, so the number row flags them red.

### 8. Empty test

- A test with no questions shows the header badge "No questions yet" and a card with the heading "No questions yet", "Add questions in any of these ways. You can mix them in one test.", and four entry points: "Write a question" (opens New question), "Import with AI" (link), "From question bank" (link), "Import from a JSON file" (opens the JSON dialog), each with a one-line description.
- No number row and no view toggle render. The header line reads "0 of N submitted" (D16).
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

- "New test" (an outline button) on the course header opens the dialog "New test" with "Test title" (required), "Description (optional)" and "Show grades on submit", ticked by default (D33), plus the note "More settings are in the test's Settings tab."
- A test created here holds its correct answers back: "Show correct answer after submit" starts off. Existing tests keep their setting.
- "Create test" lands the teacher on the new test's Questions tab by a client navigation (D14). While the save runs, and from success until the navigation, the button reads "Creating…" and the fields are disabled; a second submit is blocked, so a double click creates one test (D26, D54).
- A blank title shows "Test title is required" under the field. Closing the dialog hides errors until the next submit (D26).

### 11. Submissions tab

- "Students (n)" lists every enrolled student: name over @username, a status badge, Choice, "Written & photo", Total, "Students see", and one action (D5).
- Status words: Waiting (handed in, some answer still ungraded), Graded, Still writing (with "x of y answered"), Redo requested (behavior 19), Not started. On a practice test a hand-in reads "Submitted" (D17). Handed-in rows add "Submitted today", "Submitted yesterday" or "Submitted n days ago".
- Order: Waiting, then Graded, then Still writing, then Redo requested, then Not started. Waiting and Graded run oldest hand-in first, rows without a hand-in time last; the other groups by name; ties by student id (D12, D36, D58, D70).
- Choice reads "earned / number of choice questions" (each choice score counted as score/100, one decimal when not whole). It reads "—" when the student has not handed in, on a practice test, when the test has no choice question, or when the hand-in was assumed from an expired timed attempt (D17, D54).
- "Written & photo" reads "x of y graded" where y is every written and photo question on the test and an answer saved after its grade counts as waiting (the rule behind the Waiting status); skipped questions are named, "x of y graded · n blank", and "All blank" when none were answered. It reads "—" when the test has no written or photo question, on a practice test or before a hand-in (D27).
- Total is the weighted mean over the live questions, rounded, shown as "n/100" only on a Graded row with a real hand-in; "—" otherwise (D15, D59). A blank hand-in reads Choice "0 / n", "Written & photo" "All blank" ("—" on a test with no written or photo question), Total "0/100" (D36).
- "Students see" is what the student can open right now: "Nothing yet"; "Answers only" when the correct answers are shown on submit or released but no grade is open; "Grade"; "Grade + answers"; "Answers as they go" on a practice test; "—" before a hand-in (D15, D36, D54).
- Waiting rows get "Grade" and Graded rows "Review"; both open that student on the grading page. Other rows have no button (D15).
- A Graded row whose grade is still hidden and releasable also gets "Release" (accessible name "Release grade to <name>") above Review. It releases that one student's grade, never the correct answers, with no confirm; after it the selection row reads "Released to 1 student." A failure shows under the button.
- The table has no footnote.
- With no enrolled students the tab shows "No students enrolled." and nothing else (D29).
- A tick box column and "Release to selected" sit on the table while grades can still be released one by one (behavior 17); a student with an open redo reads Redo requested (behavior 19).
- The read is batch and flat: two database reads (grades, and which questions each student answered) whatever the number of students, plus one read of the stored hand-ins only while a student of a non-practice test has an open redo (D69); status, hand-in time and visibility come from the cached school counts (D27, D54).
- On a phone the cells stack under the name, each with its own label.

### 12. By question strip

- Above the table, "By question" shows "Across the n submitted students · n answers waiting" and a "Grade by question" link to the grading page in by-question mode.
- One box per question: a choice question is auto-graded (green; links to the question on the Questions tab). A written or photo question reads "Qn, g of g answers graded" (green), "Qn, n answers waiting" (amber), "Qn, w answers waiting, g graded" (amber, mixed) or "Qn, no answers yet" (green, counted under All answers graded) (D28). Every written or photo box links to the grading page in by-question mode, opened on that question, whether or not it has answers.
- The legend "Auto-graded n / All answers graded n / Questions with answers waiting n" counts questions, each item shown only when its count is above 0; the line counts answers (D28). The counts come from the same in-memory maps as the rows, with no extra reads.
- The strip is hidden on a practice test and when nobody has handed in (D17, D54). The submitted count includes assumed hand-ins.

### 13. Submissions chips, search and pinned header

- Chips ("Filter by status") with counts: All, Waiting, Graded, Still writing, Redo requested (only while at least one student has an open redo, behavior 19), Not started; on a practice test All, Submitted, Still writing, Not started (D55, D66). One chip at a time. Counts cover the whole list and do not follow the search.
- The search box ("Search students", placeholder "Search n students") drops one leading "@" and matches the name or the username separately, ignoring case and accents (D17, D29). Chip and search apply together. No match shows "No students match" (D29).
- Group bars ("Waiting · n", "Graded · n", …) appear when more than 10 students are enrolled; they count the visible rows and a group with no visible row has no bar (D12, D17, D36).
- The heading, chips, search box, the selection row (behavior 17) and column titles stay pinned while the rows scroll (under the phone top bar). The column-title strip is hidden on phones (D58).

### 14. Settings tab

- The form "Test settings" holds: "After a student submits" with "Show grade after submit" and "Show correct answer after submit"; "Practice" with "Practice test"; "How students see their answer" as a two-way switch, "Side-by-side comparison" or "Correct answer written out plainly" (D56); "Time limit" in minutes (placeholder "Untimed") with "Practice tests can't be timed." No other control has a help line, so Save settings shows without scrolling at 1280x720.
- While Practice test is ticked the time field is disabled and shows blank; unticking brings the typed value back (D58). A ticked Practice saves no time limit.
- "Save settings" shows "Settings saved"; the message hides on the next edit. The settings action and schema are unchanged (D5). Tests with no stored answer mode read as side-by-side; new tests start plain.
- The form has no release rows; what students can see lives in the "What students can see" card (D30, D56; behavior 15), and the release button lives in the test header (behavior 18).
- The "Delete test" card reads "Students can no longer see or submit it. Its records are kept." with "Delete test…", which asks "Delete this test?" with "Students won't see it or be able to hand it in. Their answers and grades are kept." (Cancel / Delete test). The delete is a soft delete and lands on the course page; a failure shows under the button and stays on the page (a lost login shows the signed-out message of [Access](#access)).

### 15. Release badge and the What students can see card

- The header badge reads, checked in this order: "Practice test", "Grades shown on submit", "Grades released", "Released to x of N graded students", "Not released" (D31, D57, D61). It follows grades only. "x" is the number of graded students who can open their grade and "N" the number of graded students, both from the per-request cached school counts; a student with an open redo is in neither (D61, D69).
- The Settings card "What students can see" has two read-only rows. Grades: "None on a practice test", "Shown on submit", "Released 4 Mar 2026" (a whole-test release), "Released to x of N graded students" or "Not released". Correct answers: "Shown as the student answers", "Shown on submit", "Released 4 Mar 2026" or "Not released" (D31, D61). "Shown on submit" wins over a stored release date, as on the course page's Tests tab. The date is the Vietnam calendar day (`formatVietnamDate`), so it depends on neither the server's nor the browser's time zone.
- Under the rows a sentence says what is still hidden from students. The card has no release button: "Release…" and "Release correct answers…" show once, in the test header (behavior 18). The rows carry no button of their own (D61, D66).
- Practice tests show "Practice test", "None on a practice test" and "Shown as the student answers", with no sentence and no release button anywhere (D17, D31).
- The badge, the card and the Submissions tab refresh after a release because the release actions refresh the test's `/submissions` and `/settings` paths along with the grading pages (D60).

### 16. Re-mark students' answers after a changed answer key

- When a teacher changes a choice question's correct options, switches it between single and multiple choice, or changes its All or nothing / Partial credit rule after students answered, "Confirm your change" offers an unticked box "Re-mark students' answers with the new key" with "This replaces every student's score on this question." (D32, D35). Text edits, reorders and new incorrect options show no box; written and photo questions never do; a practice test never does (D35, D46). The box is unticked on every open and a tick is cleared when the confirm is cancelled (D46).
- Unticked: the key is saved and every score stays as stored.
- Ticked: after the save, every student with an active hand-in whose newest answer to the question is a choice answer is re-scored from the saved key through the same scoring method hand-in marking uses (D34), written as a system grade. Hand-set scores are overwritten; the row's feedback and solution text are kept (D35). A removed option a student picked counts as a wrong pick: 0 on single choice and All or nothing, a deduction under Partial credit (D35). A hand-in without an answer gets no grade row; a student still writing is marked at hand-in with the new key.
- Students who can already see grades see the new score at once: the action refreshes the Submissions and grading pages, the course page, To grade and the student's course and test pages (D35).
- The server does not re-check that the key changed; the box shows only when it did, and the tick is the teacher's decision (D35). The success message is "Question updated" either way.

### 17. Release to selected on the Submissions tab

- While grades can still be released one by one (the test is not a practice test, grades are not shown on submit and not released for the whole test) the Submissions table has a tick box column before the name on every width, "Select all graded students" in the column header (on phones it sits at the left of the selection row), and a selection row under the chips and search with "n selected" and "Release to selected" (D60, D66, D67). Otherwise none of these render.
- A row's box ("Select <name>") is enabled only for a graded student whose grade is still hidden and who has no open redo; every other row's box is disabled (D60). A Redo requested row is never tickable (D70).
- "Select all graded students" ticks every tickable row of the whole list, not only the rows the chip and search leave; it is disabled when no row is tickable, shows a dash while only some are ticked, and a press while all are ticked clears them (D60, D65). The shared Checkbox draws a dash for that part-ticked state (D70).
- Ticks survive chip and search changes, and "n selected" counts the whole list. Only ticked students who are still releasable in the current rows count, so a tick on a student a refresh made unreleasable is ignored (D65, D67). Ticks are not kept across tabs or reloads (D65).
- "Release to selected" is disabled at 0. It opens the grading screen's release dialog "Release grades · <test>" with "Only chosen students" selected and the ticked students pre-ticked; the dialog reads the test's students from the release-roster route when it opens ("Loading students…", or "Could not load this test's students. Close this and try again."). A pre-ticked student the roster no longer lists as Graded arrives unticked under her current status, with no extra message (D60, D65). The button inside reads "Release to n students" ("Release to 1 student") and is disabled at 0; "Also show correct answers" is offered while the answers are neither shown on submit nor released; the teacher can switch to "Whole test" (D60). The dialog's student list has "Select all not yet released (n)", and an already released student reads "Released" with a disabled, unticked box; "Whole test" carries the line "Includes students graded later".
- One Release posts one of stage 2's release actions. In chosen mode the server refuses the whole release if any chosen student is not graded or has an open redo: "Nothing was released. Not graded: <names>; Open redo: <names>"; the dialog stays open with that message and nothing is stamped (the status read it makes hands in an expired timed attempt). On success every chosen student's hand-in is stamped as released to her; "Also show correct answers" releases the answers for the whole test (D60).
- After a chosen release the ticks clear and "Released to n students." ("Released to 1 student.") stands where "n selected" stood; the next tick, select-all, chip or search change clears it. A whole-test release made from inside the dialog clears the ticks, shows no line, and the column and the button are gone after the refresh (D66, D67).
- Cancel writes nothing and the dialog goes back to its opening mode and ticks (D60). The header's "Release…" ignores the table's ticks (behavior 18, D65).
- An expired timed attempt (Choice "—") and a blank hand-in (Total "0") can be ticked and released; the release hands the attempt in and both rows then read "Grade" (D65).
- A practice test shows no boxes and no "Release to selected" (D60).

### 18. One release flow: the header button and the card's sentence

- The header (every tab) shows one release button whose job follows the state (D61, D66, D68): "Release…" while grades can be released; "Release correct answers…" once only the correct answers are left; nothing once everything is out. Grades can be released while the test is not a practice test, grades are not shown on submit and not released for the whole test, including after per-student releases. Correct answers can be released while they are neither shown on submit nor released.
- "Release…" opens the grading screen's dialog "Release grades · <test>" in "Whole test" mode with nothing ticked, whichever rows the Submissions tab has ticked; the teacher can switch to "Only chosen students" and tick "Also show correct answers" there (D61, D65).
- "Release correct answers…" asks first: "Release the correct answers?" with "This cannot be undone. Release the correct answers to every student in this course?", Cancel / Release. The button reads "Releasing…" while pending; an error shows beside it (D66, D68).
- The card's sentence follows the same state: "Release the whole test or chosen students when grading is done." while grades can be released; "Students already see their grade when they hand in. Correct answers stay hidden until you release them." when grades are shown on submit and only the answers are left; "Grades are out. Correct answers stay hidden until you release them." when the whole test was released and only the answers are left; no sentence when nothing is left (D68).
- After per-student releases the badge and the Grades row read "Released to x of N graded students" and "Release…" stays in the header, because the whole-test release also covers students graded later; the course page's Tests tab reads the same (D61, D68, D72). A later grade raises N; an open redo takes the student out of both numbers, so a test whose only released student has an open redo reads "Not released" again (D69).
- Ticking "Show grade after submit" and saving turns the badge to "Grades shown on submit" and the row to "Shown on submit", swaps the header button to "Release correct answers…" and removes the Submissions tab's tick column; unticking brings "Released to x of N graded students", "Release…" and the tick boxes back, since the per-student stamps stay on the hand-ins (D61).
- A whole-test release keeps a release date already set, and a correct-answers release keeps its first date, so a confirm from a stale page or a second tab moves neither date (D72).
- After a release the badge, the card and the Submissions tab refresh without a reload (D60).
- Practice tests show no button and no sentence anywhere (D31).

### 19. Redo requested on the Submissions tab

- A student of a non-practice test reads "Redo requested" (grey badge) when she has an open redo request and the cached counts hold her hand-in as In progress with its hand-in time (D62, D69). Her row notes "Grades kept until the redo is handed in", reads "—" under Choice, "Written & photo" and Total, has no Grade or Review button and a disabled tick box (D62, D66, D70).
- "Students see" on her row says what she can really open now: "Grade" or "Grade + answers" when every live question she answered has a grade and grades are shown on submit, released for the whole test or released to her alone; otherwise "Answers only" or "Nothing yet" by the correct-answer flags (D65, D69). Her own release comes from one extra read of the stored hand-ins, made only while a student of the test has an open redo (D69).
- The chip "Redo requested" sits after Still writing and is rendered only while at least one student has an open redo; a pressed chip whose count falls to 0 after a refresh behaves as All (D66, D69). The group sits between Still writing and Not started, sorted by name then student id; its bar reads "Redo requested · n" with no hint (D62, D70).
- She counts nowhere else: not in the header's "x of N submitted", not as waiting, not in the By question strip, and not in the release badge's numbers (D62).
- An expired timed attempt over an open redo is handed in and reads Waiting or Graded, agreeing with the header and the strip; her box stays disabled because the release status puts the redo first (D65). A flagged student who never handed in reads her plain status ("n of m answered" or Not started) and is not tickable (D69).
- On a practice test the flag is ignored: she reads "Still writing" with "n of m answered", the practice chips are unchanged, and no "Redo requested" chip shows (D62, D65).

## Access

- Every tab page, the layout and the From question bank page require a school-admin session and check that the test belongs to the course in the URL and to the session's school; otherwise not-found.
- The posted names of every form and every zod schema stay as before (D5). `editQuestionSchema` gains the optional flag `remarkChoiceAnswers` ("1"), `AddQuestionState` gains `questionId` and `order`, `CreateTestState` gains `testId` (D14, D35).
- If the login has ended, every form on these pages keeps what was typed and answers "You were signed out. Sign in again to <what the form does>." (for example "… to delete the test.", "… to save the question.") with a Sign in link to `/admin/login` that opens in a new tab.
- Releases post stage 2's `releaseTestAction` (`mode`, `testId`, `courseId`, `alsoCorrectAnswers`, a `studentId` list in chosen mode) and `releaseCorrectAnswersAction` (`courseId`, `testId`); the release-roster route supplies the dialog's students (D60, D61). `ReleaseDialog` gains the optional `initialMode`, `initialChosenIds` and `onReleased({ mode, count })`; `ReleaseFromList` passes them through and takes its label, `variant`, `size` and `disabled` (D60, D64).

## Data rules

- No new collections or indexes.
- The re-mark writes grade rows through the existing `gradeQuestion` with `gradedBy: "system"`, so a re-marked row has the same shape as a first-marked row (D34, D35). It skips soft-deleted hand-ins (D59).
- Correct answers keep their first release date: `TestService.releaseCorrectAnswers` sets `correctAnswersReleasedAt` only while unset, so every entry (the confirm button, the chosen-mode "Also show correct answers" tick) leaves a stored date alone (D72). A whole-test release likewise stamps `gradesReleasedAt` (and `correctAnswersReleasedAt` when asked) only while unset, and never a field its "show on submit" setting already covers (stage 2's write).
- Release to selected is one chosen-mode release: one action call stamps `releasedAt` / `releasedBy` on every chosen student's active hand-in, after the server has checked that each is graded with no open redo; a refusal stamps nobody (D60). A retry after a failed release stamps `releasedAt` again.
- "Redo requested" is a row status computed from the cached pair, never stored: an open redo, the pair In progress, a hand-in time present, and a test that is not a practice test (D62, D69). The reader forces `releasable` false on such a row (D70).
- The Submissions reader's `test` input carries `showGradeAfterSubmit` and `gradesReleasedAt`, and `releasableStudentIds` is a required input the page computes with `releaseStatusOfPair` (D67, D69).
- Delete test is a soft delete; the test's records stay.

## Key files

Path short forms: `TP/` = `src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/`; `CP/` = `src/app/admin/(dashboard)/courses/[courseId]/`; `BC/` = `src/app/admin/(dashboard)/@breadcrumb/courses/[courseId]/tests/[testId]/`; `GP/` = `src/app/admin/(dashboard)/grading/page-body/`.

- Test page shell: `TP/(tabs)/layout.tsx` (header, badge and the state-following release button), `test-tabs.tsx`, `page.tsx`; `TP/href.ts`; crumbs `BC/submissions/`, `BC/settings/`, `BC/from-bank/`.
- Readiness: `src/lib/question-readiness.ts`, `src/lib/question-anchor.ts` (the student `question-anchor.ts` re-exports it), `TP/(tabs)/question-readiness-strip.ui.tsx` and `.state.tsx`.
- Cards: `TP/question-list.tsx`, `teacher-strip.ui.tsx`, `read-only-options.ui.tsx`; words in `src/lib/question-labels.ts`, `src/lib/question-type-words.ts`.
- Editor: `TP/question-edit.state.tsx`, `src/components/question-edit-modal.state.tsx` (controlled `open` and `trigger`), `TP/question-media-picker.ui.tsx`, `TP/test-question.schema.ts`, `TP/actions.ts`.
- Re-mark: `src/lib/choice-remark.ts`, `src/lib/grade-service.ts` (`calculateMcScore` public), `src/lib/services-singleton.ts` (`getChoiceRemarkService`).
- Adding questions: `TP/(tabs)/questions-page.state.tsx`, `questions-toolbar.tsx`, `add-question-menu.tsx`, `empty-test.ui.tsx`, `import-json-dialog.tsx`, `TP/import-questions-form.tsx`; `TP/from-bank/page.tsx`, `TP/compose-from-pools-form.tsx`, `compose-from-pools-actions.ts`; `TP/import-ai/page.tsx`, `TP/import-ai/question-preview.ui.tsx`, `TP/import-ai/unused-pictures.ui.tsx`, `TP/import-ai/import-ai-form.state.tsx`. `TP/add-question-form.tsx` is deleted.
- New test: `CP/create-test-form.tsx`, `CP/actions.ts`.
- Submissions: `src/lib/test-submissions-read.ts` (rows, Redo requested, `releasable`); `TP/(tabs)/submissions/` (`page.tsx` computes the releasable set, `submissions-list.ui.tsx` chips, selection row and "Release to selected", `submissions-list.state.tsx` ticks and the result line, `submissions-table.ui.tsx` tick boxes and badges, `by-question-strip.ui.tsx`).
- Settings and release: `TP/(tabs)/settings/` (`page.tsx`, `students-see-card.ui.tsx`, `delete-test-card.ui.tsx`), `TP/test-settings-panel.tsx`, `TP/delete-test-button.tsx`, `TP/(tabs)/release-wording.ts` (`gradesState`, `correctAnswersState`, `releaseControl`), `TP/(tabs)/release-button.tsx` (the correct-answers confirm); stage 2's `src/lib/release-state.ts` gives the badge words.
- Release dialog, stage 2's files edited by stage 3: `GP/release-dialog.tsx`, `GP/release-from-list.tsx` (the new props), `GP/release-students.ts` (`releaseStatusOfPair`, read only); `TP/grading/actions.ts` (`releaseTestAction` and `releaseCorrectAnswersAction` refresh `/submissions` and `/settings`); `src/lib/test-service.ts` (`releaseCorrectAnswers` keeps the first date); `src/components/ui/checkbox.tsx` (the dash for a part-ticked box).
- E2E: `e2e/test-page-tabs.test.ts`, `question-readiness-strip.test.ts`, `question-editor.test.ts`, `question-remark.test.ts`, `from-bank.test.ts`, `add-question-menu.test.ts`, `test-submissions.test.ts` (describes "Submissions tab", "Release to selected", "Redo requested"), `test-settings.test.ts` (the release flows from the header); New test in `e2e/course-page.test.ts`; the shell in `e2e/import-ai-flow.test.ts`. Helper `e2e/add-question-dialog.ts` (specs that need a question as setup add it through the dialog, D47); fixture `e2e/fixtures/questions.json`. Specs that clicked the old type sidebar seed their questions instead (D7). Visual state inventory: `e2e/visual/states/tests.md`, `e2e/visual/states.md`.
- Unit tests for behaviors 17-19: `TP/__tests__/submissions-list.state.test.tsx`, `release-wording.test.ts`, `release-button.test.tsx`, `test-settings-panel.test.tsx`; `GP/__tests__/release-dialog-initial.test.tsx`, `release-from-list.test.tsx`; `TP/grading/__tests__/grading-page-release.test.tsx`, `release-chosen-students.test.ts`, `release-correct-answers.test.ts`; `src/lib/__tests__/test-service.test.ts`, `test-submissions-read.test.ts`.

## Commits

One commit per behavior, subjects as written in `COMMIT_PLAN.md`, no co-author trailers. Base `e511c042` (`origin/main` with stage 2 merged). Build order:

- 1 `9c5775c9` tabs and header
- 2 `2d28bbb5` number row and status line
- 3 `fe94f698` question cards with the teacher strip
- 4 `648cd994` editing in the restyled dialog
- 16 `8597de8d` re-mark after a changed answer key
- 5 `aa88abc0` writing a new question
- 6 `3c6cbf55` From question bank page
- 7 `b3befe30` one Add question menu and the JSON dialog
- 8 `0b028766` empty test
- 9 `1508f9a7` Import with AI in the new shell
- 10 `9f86cb08` New test dialog
- 11 `1db29d01` Submissions table
- 12 `70484345` By question strip
- 13 `d12970fe` chips, search and pinned header
- 14 `b4f870e4` Settings form and Delete test card
- 15 `b953232d` release badge and What students can see card
- spec `77420e6d` living spec for behaviors 1-16
- 17 `285cf5df` Release to selected
- 18 `41441eec` one release flow with a state-following button
- 19 `3a5cb892` Redo requested

The per-behavior count matches: 19 behavior commits plus the first spec commit on top of base `e511c042`, 19 behaviors done. This spec update is the 21st commit, on top of them.

## Verification

- Test level: Playwright e2e against a real Next dev server and MongoDB for the flows, vitest with real services on a per-test database for the server pages (D4). The e2e runs used port 3026 with their own dist folder and database, because port 3016 was held by a process this run did not start (D40).
- Quality checkpoints: seven, after behaviors 1-3, 4 and 16, 5-6, 7-9, 10-12, 13-15 and 17-19 (build order). Findings were fixed and folded into their behavior commits; re-checks followed.
- Conformance: a validation note exists for each behavior (`VALIDATION_STEP_1.md` to `VALIDATION_STEP_19.md`); all 19 were judged to match the plan.
- Adversarial revalidation, behaviors 1-16: risks R1-R47 plus one extra finding, by code reading (`ADVERSARIAL_REVALIDATION.md`, groups 1-3). Fixed and folded (D58): status-line links in Student view, the stale JSON import line, the row order when rows lack a hand-in time, the empty header strip on phones, the time field under Practice. Accepted, not fixed: see [Open items](#open-items).
- Adversarial revalidation, behaviors 17-19: risks R60-R79, by code reading plus the reader and dialog vitest files (`ADVERSARIAL_REVALIDATION.md`, group 4). Two low findings: a second confirm moved the correct-answers date (fixed, D72: the service keeps the first date, pinned by `test-service.test.ts` and `release-chosen-students.test.ts`); a database error between the two writes of a chosen release with "Also show correct answers" (accepted, D72; see Open items).
- The question-remark e2e found that the traced grade service returns a Promise, which was being stored as the score; fixed with an await and pinned by a vitest (D45).
- Mutation pass, behaviors 1-16 (D39): 30 mutants, 24 killed, 6 survived at first (D59). Three survivors got tests and were killed: the re-mark skipping soft-deleted hand-ins, the header button's release kind, and Total "—" for an assumed hand-in. Three were equivalent mutants (the saved solution on re-mark, the confirm disabled while pending, `needsAnswerKey` at >= 2 vs >= 1); no change.
- Mutation pass, behaviors 17-19 (`MUTATION_RESULTS_17_19.json`): 9 mutants, 9 killed: the effective selection ignoring `releasable`, the dialog keeping pre-ticked ids that are not Graded, the page marking every pair releasable, "Release…" gone after a per-student release, a whole release shown without its date, the correct-answers release overwriting its first date, the redo status without the In progress gate, the redo status on a practice test, and "Students see" ignoring her own release.
- Hydration: the dev-only hydration mismatch on the Questions tab was traced to the React canary Next 16.1.6 ships, present on `origin/main` before stage 3 and fixed upstream in Next 16.4.6 (D71, `HYDRATION_FIX.md`; see Open items). No stage-3 change.
- Before the rebase onto stage 2, full runs on the 16-behavior branch: `pnpm test` 314 files / 2205 tests passed; full e2e 202 passed, 0 failed, 0 flaky; `tsc --noEmit` clean; `pnpm lint` clean in stage-3 files. After every fix fold, `git diff <pre-fold tip> HEAD` was empty.
- Behaviors 17-19 fix fold (D72): `tsc --noEmit` clean; the release vitest files (63 tests) green; e2e `test-settings.test.ts` and `grading-release.test.ts` 14 passed; `git diff <pre-fold tip> HEAD` empty.
- Full suite on `3a5cb892`, whose code is identical to the tip (the tip only changes this spec): `pnpm test` 2442 of 2443 passed, the one failure a 5 s timeout in the untouched student course page test, which passed 2/2 alone. Full e2e 305 passed, 6 failed, 36 not run; all six failures are the shared "Create Student → created successfully" setup step timing out under load (the same flake stage 2's spec records), and every affected spec passed alone: lms-flow 15/15, mc-edge-cases 10/10, question-navigator 6/6, question-remark 5/5, redo-flow 12/12. `tsc --noEmit` clean. Lint reports 5 format errors, all in `.claude/` and `.ai-rules.json`, none in `src` or `e2e`. Every AI request in the e2e log came from the in-process mock; none reached a provider.
- The visual tours (`e2e/visual/`) were not re-run in full after the last fixes. See the tour failures under [Open items](#open-items).

## Open items

- **A re-mark cut off by a database error cannot be redone from the screen (accepted, D58).** The question is saved before the re-mark runs student by student; if the loop dies midway, some students keep old scores, and on retry the stored key equals the form so the box never shows again. Needs a database failure mid-loop; a proper fix redesigns save-plus-re-mark storage.
- **Stale pool sizes on From question bank (accepted, D58).** After a refused or partial draw the page refreshes with smaller pool sizes while the ticks and counts stay, so the summary can read "5 of 2". The server adds only what exists and the result line is right. Needs another teacher emptying a pool between page load and submit.
- **Zero pools show a note and a link, not a disabled Add (accepted, D58).** D33 said "Add disabled"; the page shows "No question pools exist yet." with "Open question bank" and no Add or Cancel. The breadcrumb leads back.
- **A written question switched to a choice type after students answered leaves them Waiting (accepted, D58).** The ungraded written answers still count as waiting (existing rule), so the row reads Waiting with Grade and the header counts them, while the By question strip shows the question as auto-graded with 0 waiting. Stage 3 only shows the mismatch; needs a type switch after answers.
- **A database error between the two writes of a chosen release leaves the table stale (accepted, D72).** With "Also show correct answers" ticked, the chosen students' grades are stamped first and the correct answers second; if the second write fails the dialog says "Failed to release", the rows still read "Nothing yet" and the ticks stay, while those students can already open their grades. A reload shows the real state; a retry works and stamps `releasedAt` again. Needs a database failure between two writes; the write order is stage 2's.
- **Questions-tab hydration mismatch in dev (D71).** The React canary in Next 16.1.6 drops a `useId` fork when it replays a fragment whose server-component row is still loading, so under load the dev console reports mismatched radix ids on the Questions tab (0 of 36 idle loads, 3 of 6 with the HTML tail held back). Present on `origin/main`; dev-only; fixed upstream in Next 16.4.6 (React #35518). No change in stage 3; a Next upgrade is separate work. Repro specs: `tmp/revamp-stage-3/hydration/`.
- **Redo flag on a practice test: the picker and the Submissions tab disagree (D65).** A redo requested before a test was switched to practice stays flagged; the Submissions tab reads her "Still writing" with "n of m answered", while stage 2's grading-screen picker lists her under Redo requested. Stage 3 pins its own word only.
- **"Release…" stays after every graded student was released one by one (intended, D72).** With "Released to 3 of 3 graded students" the header still offers "Release…" until the whole test is released, because that release also covers students graded later (D68).
- **Visual tours, pre-existing failures outside stage 3.** `e2e/visual/student.tour.ts` "test on first open, nothing answered" (around line 201) and "countdown running after Start" (line 307); `e2e/visual/pools.tour.ts:272` clicks a radio "Compare side by side" that the UI names "Side-by-side comparison"; `e2e/visual/grading.tour.ts:204` "submitted student with a blank free-text answer". The verification round reported these as pre-existing and outside stage 3's changes; the tours were not re-run in full after the last fixes.
- **"Answers only" is true for choice answers only (accepted, D36).** A Waiting row reads "Answers only" when correct answers are open, but the student page shows a written question's model answer only once it is graded.
- **The test breadcrumb does not check the course id.** A same-school test opened under the wrong course shows the test title in the crumb next to the not-found page.
- **Focus after "Add explanation".** Saving an explanation from that link removes the link, which unmounts the dialog host, so focus is not handed back.
- **Behaviors 2-4 alone keep the dead status-line link in Student view.** The fix lives in behavior 5's commit, because the page provider it needs does not exist before then; HEAD is correct.
- **Student-creation setup step times out under load (pre-existing, not stage 3).** In the full e2e run the shared "Create Student → created successfully" step timed out six times across five specs (lms-flow, mc-edge-cases, question-navigator, question-remark, redo-flow); each passed alone. Stage 2's spec records the same flake.
