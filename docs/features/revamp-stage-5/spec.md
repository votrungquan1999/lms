# Revamp stage 5: student shell, home, course page, start, waiting and redo screens

Living spec for stage 5 of the LMS revamp. It describes the code on branch `feat/revamp-stage-5` (18 behavior commits plus this spec commit, on base `fb4a3a1a`, which is `origin/main` with stage 4 merged; not pushed, no PR yet).

- The behaviors below restate what the code does, so this file stands alone. The stage's decision log lives in the workspace `tmp/revamp-stage-5/DECISIONS.md` (not committed).
- "Teacher" in the UI is the school-admin role in code. "Nickname" is the name a student sets on the Your name page; "typed name" is the name stored when the account was made (typed by a teacher, or given at sign-up).
- Stage 5 gives the student side the new look: a pinned top bar with a name menu, a Your name page whose nickname teachers see, a home with Recent results, To do, Waiting for grades and join-request notices, a new All results page, the course page with status words, filters and search, the timed start page, the message after handing in, redo notices, and phone layouts.
- Teacher screens change only in the student name they show: the nickname, with the typed name kept on the results PDF and Export results, and a muted "Set by you" line on the Students pages.
- Taking a test and the graded result keep today's look inside the new top bar; their restyle is stage 6.
- One new optional field on the student record (`displayName`, the nickname). No migration, no new collection, no new index.

## Status

- All 18 behaviors done, one commit each (see [Commits](#commits)).
- Behaviors 1-2 and 16 are the top bar, Your name and the phone menu; 3-4 the teacher screens; 5-9 and 12 the home and All results; 10-11 the course page; 13-15 and 18 the test page (start page, after hand-in, redo); 17 the phone home and course page.
- Final check at the tip: see [Verification](#verification).
- Open items are listed at the end under [Open items](#open-items).

## Behaviors

### 1. Top bar and name menu

- Every student page has a top bar pinned to the top of the window, 64px tall (56px on a phone). On the left: the STEM Venture logo tile and name, which link to `/student/dashboard`.
- From 768px up, a "My courses" link sits beside the logo and also opens `/student/dashboard`. It is marked current (`aria-current="page"`) on home, All results and a course page, and not on Your name or any test page, the start page included.
- On the right, a name button shows an avatar, the student's name and the active school's name, and opens the name menu.
- The menu shows the name and "@username", then a "Switch school" radio group only when the student belongs to 2 or more schools, then "Your name" (to `/student/profile`) and "Sign out".
- Picking another school calls the existing school-switch action; the server still refuses a school that is not on the student's list. Picking the active school does nothing. A switch after the login ended goes to `/student/login`.
- Sign out signs out of the auth client and lands on the student sign-in page `/student/login`.
- The name shown is the nickname, else the typed name. The avatar shows initials from the shared `initialsOf` helper ("O" for "Olive"), with a leading "@" dropped.
- There is no sidebar, per-course link list, school badge or school switcher. Each course is reached from its card on home. The layout reads the student and their schools, not enrollments or courses.
- The test-taking question bar sits below the top bar (`top-14 md:top-16`), and a question card the student jumps to keeps its title below both bars (the student test page passes a larger scroll margin; teacher screens keep the shared default).
- Sign out in the middle of a test asks first when a question holds an answer that is not saved (the submit check's "Not saved" group): "Sign out?" with "You have answers you haven't saved. Signing out loses them.", and "Keep working" or "Sign out". With nothing unsaved it signs out at once. The desktop menu and the phone sheet share this check.
- Switch school in the middle of a test leaves the page at once.

### 2. Your name page

- `/student/profile` is titled "Your name" with "Pick the name your teachers see. A nickname is fine." under it.
- The field "Your name (what teachers see)" opens with the nickname, else the typed name, never the "@username" fallback. The hint under it reads "Teachers see it next to your username, on tests and grades."
- "Username" shows "@username" read-only with a lock and "Your username can't be changed."
- "How you sign in" reads "With your username **olive** and password" when the account email ends in `@lms.internal`, else "With Google · <email>". The internal email never shows.
- "Your teacher sees" previews the row a teacher sees (initials, name, "@username") and follows the field as the student types.
- Save stores the name; "Saved" shows beside the buttons and the top bar shows the new name. Cancel goes to home.
- Before checking, every run of whitespace (line breaks included) becomes one space and the ends are trimmed. Empty is refused with "Enter your name"; more than 60 characters (counted by code point, so an emoji counts once) is refused with "Use at most 60 characters". A refusal shows in the hint line and keeps the stored name.
- Saving after the login ended keeps the typed name in the field and shows "You were signed out. Sign in again to save your name." with a "Sign in" link that opens `/student/login` in a new tab.
- The nickname cannot be cleared back to the typed name, only retyped. There is no uniqueness check and no teacher override.
- The nickname sits on the one student record that every school of the student shares, so it shows in every school.

### 3. Teacher screens show the nickname

- Every teacher screen that names a student shows the nickname, else the typed name, else "@username" when both are blank. Blank or whitespace-only names count as unset.
- This covers the Students pages, the course Students tab, join-request queues and approve buttons, the To grade "oldest waiting student", the grading picker, the redo dialog, the Submissions tab and the release roster.
- The grading picker and the redo dialog show "@username" beside the name, so two students with the same nickname can be told apart.
- The results PDF title ("Results report — <name>") and the Export results picker keep the typed name, because schools keep the formal name on official documents. The picker sorts by the typed name, then id, and the browser receives only each student's id, typed name and username.
- Every other teacher list keeps its own sort order and sorts by the shown name, then id.
- Teacher search on the Students pages, the course Students tab, the grading picker, the release roster and the Submissions table matches the nickname, the typed name and "@username", ignoring case and accents.
- The teacher's redo dialog asks "Ask <name> to redo <test>?" and says "They can change their answers and hand the test in again. Your grades stay until you grade again."
- The join page's "Signed in as" also shows the nickname.

### 4. "Set by you" on the Students pages

- On the school Students page and the course Students tab, a row reads "@olive · Set by you: Nguyen Thi Olive" (muted, its own element) when all of these hold: a teacher made the student (Create student or bulk import, `createdBy: "admin"`), this page's school is the one that created the student, a nickname is set, and the nickname and typed name differ after trimming (case-sensitive).
- The creating school is the first entry of the student's school list: creation writes only that school, and adding the student to another school appends.
- Students who joined by link, a different `createdBy` such as `"seed"`, and other schools that later added the account see just the nickname and "@username".
- The rule runs on the server; rows carry only the resulting text, so `createdBy` and the school list never reach the browser.

### 5. Home: greeting, To do and My courses

- `/student/dashboard` opens with "Hi <name>" (the name teachers see; the username if the record is missing).
- "To do · n" lists every test still to do, in progress or under an open redo, from every enrolled course of the active school. Practice tests are included with a "Practice" tag until handed in.
- Order: an open redo first, then in progress, then not started; within each, newest test first, then test id descending.
- Each row shows the title with a "Timed n min" tag for a timed test and "Practice" for a practice test, "<course> · n questions" and one button: Start for a test not started (no status badge, since the To do heading already says it); a blue "In progress · n of m answered" badge with Continue (Start when the timed start page will show); an amber "Redo requested" badge with Start or Continue by the same rule.
- Home's To do, Recent results and Waiting for grades links open the test page with `?from=home`, so the test page's back button and the start page's "Not now" return to My courses.
- The first 5 rows show, then "Show all n" / "Show fewer". No time left is shown on home rows.
- A test with no questions is never in To do or any to-do count.
- With courses but nothing to do the section reads "Nothing to do right now."
- "My courses" shows one card per enrolled course, newest course first, then id descending: an initial tile, the title as the card's one link (stretched over the card, so its name is just the title) and "n tests · n to do" or "n tests · nothing to do".
- Home has no number tiles and no school line.
- Opening home hands in any timed attempt whose time ran out, then reads again, so such a test is listed under Waiting for grades, never with Continue. All results and the course page do the same.
- Starting, submitting and handing in a redo refresh home and All results.
- A test saved before time limits existed reads as untimed.

### 6. Home: Recent results

- "Recent results" shows the 3 newest released results as cards: the title, the score as "91 / 100", the course and "See result ›", linking to the test page.
- "See all N ›" sits beside the heading only when there are more than 3 results. The section is hidden when nothing is released.
- A result is listed only when the test is not practice, the student's hand-in is Graded, and the grade is open to the student (shown on submit, released for the whole test, or released to this student).
- A graded but unreleased test never appears. Nor do practice tests, other students' results or courses the student is not enrolled in.
- Scores are whole numbers: the weighted mean of the newest grade of each live question; an ungraded question counts as 0.
- Order: newest release first, then test id descending. The release time is the latest of: the stamp that opened the result (none under "show grades on submit"; otherwise the earlier of the student's own release and the whole-test release), the hand-in time and the newest grade save. Editing a grade after release moves the result up.
- A test with an open redo over a released score keeps its card and old score, with an amber "Redo requested" beside it. Under an open redo, "See result ›" opens the test page, which shows the redo notice and the answers and no old score.
- The old score is the one saved on the redo request when the teacher asked for the redo, so nothing the student or teacher does during the redo changes it: answering or editing a question, or "Mark choice answers". Whether it shows is still read live from the release settings.
- A second redo asked before the first redo's hand-in is regraded hides the old score: that hand-in was still waiting for grades when the redo was asked, so the test reads "Redo requested" with no score until the new answers are graded and released. A redo asked again while one is still open keeps the open one's saved hand-in.
- A redo asked before saved hand-ins existed shows "Redo requested" with no score.

### 7. All results page

- "See all" opens `/student/results`: breadcrumb "My courses / All results" (on a phone a 44px "‹ My courses" back link), heading "All results", and one row per released result, newest release first.
- Each row shows "score / 100", the test name, the course, "Redo requested" when a redo is open over it, and "See result ›". A row opens the test page with `?from=results`, so its back button reads "Back to All results".
- It uses the same read and the same ordered list as home, so every rule of behavior 6 applies.
- With nothing released it reads "No results yet".
- No filters, search, sorting, paging or release date.
- The page checks the student sign-in itself and reads both the school and the student from the session only. The student's other schools never show.

### 8. Home: Waiting for grades

- "Waiting for grades · n" lists hand-ins whose grades the student cannot see yet: newest hand-in first, then test id descending. The section is hidden when empty.
- Each row is quiet and compact: a clock icon, the title, "<course> · submitted yesterday" (today / yesterday / n days ago, from the page's one clock); no status words, since the heading already says the rows wait. The row links to the test page.
- A test waits when it is not practice and reads Submitted, or Graded with the grade hidden. A graded-but-hidden row shows no score and never says "Graded".
- A handed-in practice test never waits; it shows only on its course page.
- A test held by an open redo is not here; it is in To do.
- A redo hand-in follows the same rule as any hand-in: it waits while an answer still needs grading, or while grades are released per student and this hand-in is unreleased. Under a whole-test release with nothing to grade, the new score shows at once in Recent results and All results.

### 9. Home: join-request notices

- Each pending join request shows a notice under the greeting: "Join request pending · <course>" over "Waiting for your teacher to approve" (`role="status"`).
- Requests from every school show, whichever school is active. Newest request first, then id.
- A request whose course is gone, or for a course the student is already enrolled in, is skipped.
- With no course in the active school, the notices show in place of the empty home (behavior 12). They also show on a phone.

### 10. Course page: rows, status words and scores

- `/student/courses/<courseId>` shows the breadcrumb "My courses / <course>", the title and the description. There is no count subtitle and no separate To do card; the tests to do are found with the To do chip.
- "Materials (n)" shows when the course has materials.
- A labelled "All tests" section, marked "Newest first", lists every test with columns Test | Status | Score | action.
- Each row: the title (the row's one title-named link), "Timed n min", "Practice" and "No questions yet" tags, and a meta line with the question count only ("30 questions", "1 question"). A handed-in practice row has no "Practice" tag, because its status badge reads "Practice". The test description is not on the row.
- Status words, score and action:
  - Not started: grey "To do", "—", Start.
  - In progress: blue "In progress · n of m", "—", Continue (Start when the timed start page will show).
  - Handed in, grade not visible: amber "Submitted — waiting for grades", "—", Open.
  - Graded and visible: green "Graded", "91 / 100", See result.
  - Handed-in practice: grey "Practice", "No grade", Open.
  - Open redo: amber "Redo requested", the old score when it was released (else "—"), Start or Continue.
  - No questions: grey "Not started", "—", Open.
- A score shows only from the same released-results list home uses, so a graded but unreleased test always reads "—".
- The test page's header badge uses the same words, so one test never reads differently on two screens. A test with no questions reads "Not started" there too.
- A course with no tests shows a "Tests" section with "No tests yet", "When your teacher adds a test to this course, it shows here and under To do on your home page." and "Back to My courses". Materials still show when the course has any.
- The page reads every row from one batched read narrowed to this student and course.

### 11. Course page: filters, search and pinned column header

- Chips All / To do / Waiting / Graded / Practice sit above the rows, each with its count, one pressed at a time (`aria-pressed`).
- Chip membership follows the row's words: To do holds to do, in progress and redo rows (a redo row that keeps its released score counts here, not under Graded); Waiting holds "Submitted — waiting for grades"; Graded holds "Graded"; Practice holds every practice test. A submitted practice test is in no chip but All and Practice. A test with no questions is only in All (and in Practice when it is a practice test).
- The search box ("Search n tests", n the course total) matches the title, ignoring case and accents ("tam" finds "Tâm"). Chip counts ignore the search text.
- When nothing matches: "No tests match".
- From 768px up the column header row stays pinned just under the top bar while the page scrolls. A phone has no column header and pins nothing.

### 12. Home with no courses

- A student with no course in the active school sees "Hi <name>", "You're not in any course yet" and three numbered steps: "Get the join link" (Ask your teacher for the course link.), "Open it and ask to join" (Your request goes to your teacher.) and "Wait for approval" (The course shows here once your teacher approves.). There is no button.
- The same page shows for a student whose courses are all in another school.
- A student with a pending join request (from any school) sees "Hi <name>" and the join notices instead of this page.

### 13. Timed start page

- A timed test the student has not started (or is asked to redo) shows a start page instead of the questions: its own breadcrumb, then a card with the status badge (same words as the course row), the title, the course and the description when there is one.
- Two tiles: "30 questions" over "20 single choice · 10 written" (only the types the test has), and "45 minutes" over "time limit".
- A blue box: "The timer starts when you press Start test." with "Leaving or closing the page does not pause the timer.", "When time runs out, your test is submitted automatically.", "All 30 questions are on one page." ("The question is on one page." for one) and "You can change any answer until you submit."
- Buttons "Start test" and "Not now". "Not now" returns to the page the test was opened from: My courses (`?from=home`), All results (`?from=results`), else the course.
- A test with no questions shows no start page, even when timed; the page reads "No questions yet" and offers no Start test.
- Starting refuses with its own words (not enrolled, the active school changed). Any other failure, including one in the checks before the start, shows "Failed to start test. Please press Start test again." A start after the login ended shows "You were signed out. Sign in again to start the test." with a "Sign in" link that opens in a new tab.

### 14. After handing in

- Once handed in, and while the grade is not visible and no redo is open, the test page shows a message between the header and the answers: h2 "Your test is submitted", "Submitted <today / yesterday / n days ago> · n of m answered." and "Your score, feedback and explanations show on this page once your teacher shares them. You'll also find it under **Recent results** on My courses." The message has no button.
- The same words show when the test is graded but not released; they say nothing about the hidden grade.
- A practice test's message has no heading and reads only "Submitted … · n of m answered."; its header badge reads "Practice".
- An h2 "Your answers" sits above the answer cards. The test title stays the page's h1. There is no "← Back to Course" link; the breadcrumb links back to the course.
- The pinned question bar stays hidden after hand-in, and the answer cards keep today's look.

### 15. Redo requested

- An open redo beats every other status word: "Redo requested" (amber) on the home To do row, the course row and the test page header badge, with one row per test however many requests are open.
- On home the test sits first in To do with Start (timed, start page showing) or Continue. It is not under Waiting for grades.
- Scores under a redo follow behavior 6: a released old score stays in Recent results, All results and the course row with "Redo requested" beside it; an unreleased one shows nowhere and the course row reads "—"; a redo with no earlier hand-in has no score.
- The test page shows an amber notice (`role="status"`, named by its h2) "Your teacher asked you to redo this test", dated by the newest open request in Vietnam time ("Requested on 22 Nov."), then "Change any answer, then hand the test in again."
- With no earlier hand-in the sentence after the date reads "Finish your answers, then hand the test in." The notice names no buttons.
- While a redo is open the test page header shows no "Average Score" and no teacher feedback.
- On a timed start page the same heading and date are followed by "You get the full time limit again." when there was an earlier hand-in; with none, the notice has only the heading and the date.
- After the redo is handed in, the test follows the normal grade rule (behavior 8).

### 16. Phone menu sheet

- Below 768px the top bar shows the logo and a 44px menu button (avatar and chevron, named "Menu, signed in as <name>") in place of "My courses" and the name button.
- The button opens a bottom sheet: a header with the avatar, the name and "@username · <school>", then "My courses", "Switch school" with one row per school (2 or more schools; the active one ticked), "Your name" and "Sign out". Every item is at least 48px tall.
- The sheet is at most 85% of the screen tall and scrolls when longer.
- The sheet closes on following a link, switching school and signing out, and when the window widens past 768px.
- The desktop menu and the sheet share the same links and actions (switch school, sign out to `/student/login`).

### 17. Phone home and course page

- Below 768px home and the course page stack into one column with no sideways scroll, long unbroken titles included.
- Student row buttons, links, chips and the search box are at least 44px tall (one shared touch-target class).
- Phone home: the newest result is drawn large with its score, course, "· Graded" and a full-width "See your result" bar; under an open redo "Redo requested" wraps beside the score and "· Graded" is not shown; other results are 64px rows; a full-width 48px "See all N results ›" row closes the results card when there are more than 3. To do rows put the title and button on one line with the meta below, and the badge under it on in-progress and redo rows. Waiting rows are at least 60px. Course cards stack.
- The join notices and the empty home reflow to the same column.
- Phone course page: the rows reflow, a 44px "‹ My courses" back link replaces the breadcrumb, the chips and search are 44px, and the column header is not shown or pinned.
- A phone course row whose score is "—" shows nothing in that spot; a real score and "No grade" still show. The desktop keeps "—" under its Score column.

### 18. Phone start page

- Below 768px the timed start page fits one screen: a 44px "‹ My courses" back link instead of the breadcrumb, the badge with "Timed n min" (the same tag as home and course rows), the title and the course.
- An "About this test" card holds the description and "Questions" / "30 · 20 single choice · 10 written" and "Time limit" / "45 minutes".
- An amber "Timed test" note: "The countdown starts as soon as you tap Start, and the test submits automatically when time runs out."
- "While you work": "All n questions are on one page. Tap **Questions** to jump to any of them."
- "Start test" is a full-width 52px bar fixed to the bottom of the screen (with the safe-area inset); "Not now" is hidden. A redo notice or a long description may scroll the page; Start test stays pinned.
- The desktop tiles and blue rules box are hidden below 768px and the phone blocks from 768px up. Both sets stay in the page with one form and one "Start test" button, so a lookup by that name always finds one.

## Access

- Every student page needs a student session and reads only the session's school and student. `/student/profile` and `/student/results` join the routes the proxy protects.
- The Your name save takes the student from the session only; a student id in the form is never read. It writes the one shared student record by id.
- The batched student read matches the student inside the session's school, so another school's student never resolves, and a teacher-side read never carries a student's score.
- The per-render student read is cached by school id and student id as two separate strings, so one student's read is never served to another.
- The join-request notices read across every school, for the signed-in student's own id only.
- The server's school-switch refusal and the start, answer and submit refusals keep their own words; only the start failure wording is the retry sentence (behavior 13).
- When the login has ended, the start, answer save, photo upload, submit and Your name actions all reply "You were signed out. Sign in again to <start the test / save your answer / submit the test / save your name>." The page keeps what was typed and shows the reply with a "Sign in" link that opens `/student/login` in a new tab. Switch school has no place for a message and goes to `/student/login`.

## Data rules

- New optional field `displayName` (the nickname) on `student`; old records lack it and fall back to the typed name. `StudentService.setDisplayName` writes it with `updatedAt` and `updatedBy`. No migration.
- `toStudent` returns the shown name as `name` (from `shownStudentName`: nickname, else typed name, else "@username"), plus `storedName` (the typed name), `displayName` and `createdBy`. The two reads that skip `toStudent` (the To grade "oldest waiting student" and the join-request owner lookup) use the same helper.
- `StudentSession` carries a required `email`, filled from the auth user, so the Your name page needs no extra query.
- `GradingCountService.getCounts(now, only)` takes `only = { testId?, courseId?, studentId? }`, each field filtering on its own (an unset field never reaches the query). Teacher callers pass `{ testId, courseId }` or nothing.
- Pairs gain `answeredCount` and `started`; tests gain `timeLimitMinutes` (missing reads as null), `showGradeAfterSubmit` and `gradesReleasedAt`; courses gain `createdAt`. Only a read narrowed to one student fills `detail`: score, the student's own release stamp, the newest grade save, and the held hand-in under an open redo.
- Requesting a redo saves `held: { submittedAt, status, score }` on the redo request: the hand-in's status and score as the lists read them then, release left out. The read takes it from the newest open request; one without it (asked before go-live) holds nothing.
- One pure check, `gradesOpenToStudent`, holds the three release tiers; the test page's `canRevealGrades` and the lists both call it.
- The weighted-mean arithmetic lives in `weightedMeanScore` and is shared by `GradeService`, the Submissions read and the student read. `GradeService` keeps its null-when-ungraded rule.
- `SchoolDirectory.listPendingJoinRequestsForStudent` returns the student's pending requests: newest first, id tie-break, course title only, skipping gone courses and enrolled ones.
- The batched student read costs a fixed handful of queries whatever the number of tests (pinned by a command-count test for 3 versus 30 tests).

## Key files

Path short forms: `S/` = `src/app/student/(dashboard)/`, `T/` = `S/courses/[courseId]/tests/[testId]/`, `D/` = `src/app/admin/(dashboard)/`.

- Top bar and menu: `S/layout.tsx`, `S/student-top-bar.tsx`, `S/student-top-bar.ui.tsx`, `S/student-menu-actions.ts`, `S/unsaved-answers-guard.state.tsx` (Sign out confirm), `S/href.ts` (`?from=` origin and back link), `src/components/sign-in-card.tsx` (logo tile), `src/components/signed-out-message.tsx`, `src/lib/signed-out.ts`.
- Your name: `S/profile/page.tsx`, `profile-form.tsx`, `profile.schema.ts`, `actions.ts`, `sign-in-way.ts`; `src/lib/session.ts`, `src/lib/auth-service.ts`.
- Shared student name: `src/lib/student-service.ts` (`shownStudentName`, `toStudent`, `setDisplayName`), `src/lib/set-by-you.ts`.
- Teacher screens: `D/students/page.tsx`, `students-table.ui.tsx`, `D/courses/[courseId]/(tabs)/students-list.*`, `D/courses/[courseId]/results-report/`, `D/grading/page-body/student-picker-rows.ts`, `request-redo-dialog.tsx`, `src/lib/course-join-request-service.ts`, `src/lib/results-report-pdf.tsx`, `src/lib/test-submissions-read.ts`.
- Student read and words: `src/lib/grading-count-service.ts`, `src/lib/student-test-overview.ts` (`loadStudentTestOverview`, `resultsList`, `waitingList`), `src/lib/student-status-words.ts` (`toDoWord`, `courseRowWord`, `headerWord`, `inChip`), `src/lib/weighted-mean-score.ts`, `src/lib/question-type-words.ts`, `src/lib/format-date.ts` (`formatVietnamDayMonth`), `src/lib/school-directory.ts`.
- Home: `S/dashboard/page.tsx`, `to-do-list.tsx`, `to-do-row.ui.tsx`, `recent-results.ui.tsx`, `waiting-for-grades.ui.tsx`, `course-card.ui.tsx`, `home-empty.ui.tsx`, `S/_ui/pending-request-notice.ui.tsx`, `S/_ui/timed-tag.ui.tsx`, `S/_ui/touch-target.ts`.
- All results: `S/results/page.tsx`, `result-row.ui.tsx`.
- Course page: `S/courses/[courseId]/page.tsx`, `course-tests-table.tsx`, `test-row.ui.tsx`, `S/_ui/status-badge.ui.tsx`.
- Test page: `T/page.tsx`, `start-test-gate.tsx`, `redo-notice.tsx`, `submitted-notice.tsx`, `test-questions-section.tsx`, `question-navigator.ui.tsx`, `actions.ts`; `src/components/student-question-card.ui.tsx` (scroll margin prop).
- Not in the tree: `S/student-sidebar.tsx`, `src/components/school-switcher.tsx`, `src/components/school-badge.tsx`, `S/_ui/empty-state.ui.tsx`, `S/_ui/stat-card.ui.tsx`, `S/dashboard/dashboard-summary.ts`, `S/courses/[courseId]/course-to-do.ui.tsx`.
- E2E: new `e2e/student-profile.test.ts`, `student-course-page.test.ts`, `student-phone.test.ts`, `student-phone-start.test.ts`; updated `lms-flow`, `redo-flow`, `mc-edge-cases`, `answer-reveal-flow`, `image-answer-annotation-flow`, `course-join-request-flow`, `course-materials-flow`, `grading-hub-flow`, `grading-student-picker`, `question-navigator`, `stale-login-landing`, `student-google-sign-in`, `timed-test-recovery`, `people-layout`. Visual tours `e2e/visual/student.tour.ts` and `people.tour.ts` with their state notes; `scripts/seed-test-states.ts` gives one teacher-made student a nickname.
- Unit and page tests sit in each folder's `__tests__/` and in `src/lib/__tests__/`; `src/tests/student-home-seed.ts` seeds the home cases.

## Commits

On base `fb4a3a1a`, in branch order:

- 1 `6b2e3def` top bar and name menu
- 2 `61e830c2` Your name page
- 16 `b7a7baa3` phone menu sheet
- 3 `74a68095` teacher screens show the nickname
- 4 `01e08352` "Set by you"
- 5 `a0b6ffc4` home greeting, To do and My courses
- 6 `87fccc77` Recent results
- 7 `fa25629c` All results page
- 8 `7a5621cb` Waiting for grades
- 10 `d807579c` course page rows
- 11 `3fb916dd` course page filters, search and pinned header
- 9 `f1150840` join-request notices
- 12 `80622bd2` empty home
- 17 `7841ef87` phone home and course page
- 13 `d91378d6` timed start page
- 14 `529ff2f6` after handing in
- 15 `df46a548` redo requested
- 18 `aef914d4` phone start page

## Verification

Every figure below (test counts, pass counts, mutants, risks, the production check) is reported from the stage's progress log and decision log in the workspace; none was re-run when this spec was written. The behavior claims above were checked against the code at the branch tip.

- Test level: vitest page and service tests on a real local MongoDB, and Playwright e2e against a real Next dev server where a browser is the point (pinned bars, phone sizes, the menu sheet, sign out, school switch). Visual tours for the student and people pages.
- E2E runs used port 3036, database `lms_e2e_stage5` and dist folder `tmp/next-e2e-stage5`, so they never share a port, database or build folder with another worktree or the owner's dev server.
- Quality checkpoints: six, one per build batch (behaviors 1, 2 and 16; 3 and 4; 5 to 8; 10 and 11; 9, 12 and 17; 13, 14, 15 and 18). Findings were folded into their behavior commits.
- Conformance: every behavior was judged to match the plan; the small gaps found were closed.
- Adversarial review: 58 risks were listed before building and checked after; no unreleased score leaks were found. The low findings were fixed: a regraded result sorts by its last grade save, every failed start shows the retry sentence, the never-handed-in redo notice names only buttons on screen, plus small layout and wording fixes (logo tap size, sheet height, "My courses" casing, the two new routes protected).
- Tests pin that the old score under a redo is the saved one: editing an answer, "Mark choice answers" after a changed choice, and a second request while one is open all keep it, while an ungraded hand-in or a second redo over an unregraded hand-in shows no score.
- Mutation pass: 30 mutants, 27 killed, 2 equivalent (the per-student filter on answers, grades and starts, which only saves reads because enrollments already narrow the pairs; the held status of a blank practice hand-in, which nothing reads), 1 survivor: flipping the equal-`createdAt` id tie-break. A test that seeds two tests with the same `createdAt` pins it.
- Final check after the fixes: e2e 126 passed, 0 failed, over 20 specs; `tsc --noEmit` clean; biome clean on the changed files.
- Visual tours: people 14/14 passed. Student tour: 19 passed with the known frozen-clock steps excluded (see [Open items](#open-items)). The snaps looked at: name menu open, Your name, home, empty home, All results, course tests list, empty course, timed start page, phone home, phone menu sheet, phone course page and phone empty home.
- A production check (read-only, allowed by the owner) found 1 school and 6 students, all teacher-made, each in exactly 1 school, none still on the old single-school field, so reading the creating school as the first school is right for every record today.

## Open items

- **The creating school is read as the first school on the student's list.** A record merged by the single-school backfill could list its creating school second; that school's teachers would then not see "Set by you" for it. Production has no such record today.
- **"My courses" is not marked current on the start page.** The canvas marks it; the layout cannot tell the start page from the taking view without page data.
- **Stage 6 parts drawn on stage 5 boards are left out:** the start page's flag bullet and phone flag tip, the phone after-hand-in "Still to do" list and "Left blank" strip, and the after-hand-in pinned bar with grey boxes.
- **The student visual tour's timed steps fail on main too.** The tour freezes the browser clock at 2026-09-23 while the server uses today's date, so the timed drill's deadline sits far past the frozen clock and the countdown hands the test in at once. The post-submit snaps (after hand-in, read-only saved answer, all visibility off) were not captured. Fix outside stage 5: freeze the tour clock relative to the server date.
- **No leave guard on Switch school mid-test.** Sign out asks first only when an answer is unsaved (behavior 1).
- **The desktop menu and the phone sheet keep two item lists** sharing the same links and actions; they would be merged into one list if a third copy appears.
