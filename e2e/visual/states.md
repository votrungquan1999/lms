# Visual QA state inventory

One line per `snap()` call. Tiers rank states by how likely they are to hurt someone, not by how many branches the code has: **T1** reachable in normal use, **T2** rare but the user gets stuck, **T3** cosmetic-only, **skip** proven unreachable with the source line that proves it.

Assembled from e2e/visual/states/*.md — edit those, not this file.

# courses

Routes: `src/app/admin/(dashboard)/courses/page.tsx`,
`src/app/admin/(dashboard)/courses/[courseId]/page.tsx`,
`src/app/admin/(dashboard)/courses/[courseId]/results-report/page.tsx`

## Captured

- [T1] courses/list: every course as a row with students, tests, grading pill and action — the seeded one, a long spaced title, an unbroken email-like title (courses-list.ui.tsx)
- [T1] courses/create-dialog-blank: the New course dialog just opened, both fields empty
- [T2] courses/create-invalid: Create submitted with a whitespace-only title — the action's "Course title is required" alert (actions.ts:11)
- [T1] courses/detail-seeded: seeded course detail (Tests tab) — Needs your action card and All tests with Submitted, Grading and Students see
- [T1] courses/detail-empty: a freshly created course — no students, no materials, no tests, no join link yet
- [T1] courses/detail-long-title: detail + breadcrumb of a course whose title is a long name with spaces
- [T1] courses/detail-unbroken-title: detail + breadcrumb of a course titled with one unbroken email-like string, description an unbroken URL
- [T1] courses/enrollments-dialog: Add students on the seeded course — 16 students, all pre-ticked, list clipped at max-h-[80vh]
- [T2] courses/enrollments-none-ticked: the same dialog on a course with nobody enrolled — 16 students, none ticked
- [T1] courses/results-report: Export Results for the seeded course — 16 student radios, 2 test checkboxes, Export PDF disabled
- [T1] courses/results-report-selected: one student and one test picked, Export PDF enabled
- [T2] courses/results-report-empty: Export Results for a course with no students and no tests — two headings with nothing under them and a dead Export button

## Not captured

- [skip] courses/list-empty: the "No courses yet" branch (page.tsx:57) needs an empty course collection; the seeded course is shared and must not be deleted
- [skip] courses/create-success: the dialog's success banner (create-course-form.tsx:69) only renders right after a create, so capturing it would add a throwaway course to the shared list on every run
- [skip] courses/detail-not-found: notFound() (\[courseId\]/page.tsx:48) renders Next's built-in 404 — there is no custom not-found.tsx anywhere under src/app, so nothing course-specific to review
- [skip] courses/enrollments-no-students: "No students found" (enroll-student-form.tsx:132) needs zero students in the shared seeded database

## entry (src/app/page.tsx, src/app/redirect/page.tsx, src/app/admin/login/page.tsx, src/app/student/login/page.tsx, src/app/join/[token]/page.tsx)

- [T1] entry/landing: `/` signed out — the two role cards (Student / Administrator)
- [T1] entry/admin-login: `/admin/login` signed out — Google sign-in card
- [T1] entry/student-login: `/student/login` signed out — username/password card, no errors
- [T1] entry/student-login-empty-submit: Sign In clicked with both fields blank — the browser's own `required` bubble, the app shows nothing of its own (student-login-form.tsx:72,84). Capture is flagged `stable: false` because Chromium's bubble is transient; the image still holds it
- [T2] entry/student-login-blank-username: username `"   "`, password `password123` — the only reachable path to the form's own "Username and password are required" (`required` treats whitespace as filled; student-login-form.tsx:36-37)
- [T2] entry/student-login-wrong-credentials: unknown username + wrong password — "Invalid username or password" (student-login-form.tsx:48)
- [T2] entry/join-invalid-token: `/join/this-token-does-not-exist` — "Invitation no longer valid" card (join-page.ui.tsx:39)
- [T1] entry/join-valid-token: a live invite path read off the seeded course — invite card with the self-signup form and the Google button
- [T2] entry/redirect-logged-out: `/redirect` with no session — **HTTP 500**, not the landing page (see notes)
- [T2] entry/admin-url-logged-out: `/admin/students` opened with no session — lands on `/admin/login`; `/admin/students` is outside proxy.ts's `protectedRoutes` (proxy.ts:5-10), so the dashboard layout's guard does the redirect (page-guard.ts:46-47)
- [T2] entry/admin-url-forbidden: `/admin/students` opened by a signed-in student — the 403 "Access Denied" page (page-guard.ts:49-50 → forbidden.tsx)
- [skip] entry/redirect-logged-in: unreachable as a screen — every branch of RedirectPage calls `redirect()` and it returns no JSX (redirect/page.tsx:28-41); signed in as admin it just lands on `/admin/grading` (the grading tour captures it)
- [skip] entry/admin-login-unclassified: needs a real Google OAuth round trip to mint a session with no admin/student record (admin/login/page.tsx:37-38); not drivable offline
- [skip] entry/join-google-*: `?google=1` provisioning branches need a completed Google OAuth callback (join/[token]/page.tsx:76-88); not drivable offline

## grading (src/app/admin/(dashboard)/grading/page.tsx, grading/[testId]/page.tsx, courses/[courseId]/tests/[testId]/grading/page.tsx)

- [T1] grading/hub-needs-grading: To grade — one course group with a waiting test row
- [T1] grading/workspace-student: /admin/grading/seed-test-visible as a grader lands on it — top bar with the student picker, number row, the first waiting student's answer and the grade panel
- [T1] grading/student-in-progress: bob focused — one free-text answer, grade form open, test not submitted
- [T2] grading/grade-in-progress-confirm: "Bob InProgress is still writing. Grade anyway?" dialog after picking bob in the student picker; Grade anyway is never clicked
- [T1] grading/student-blank-free-text: dan focused — submitted with the free-text left blank (the MC answers are auto-graded, so the roster badge reads Graded 2/2)
- [T1] grading/student-graded: frank focused — every question scored, feedback filled in
- [T1] grading/student-redo-requested: ivy focused — her answers read-only under "read-only while the redo is open", no grade panel
- [T1] grading/student-ai-suggestion: noah focused — AI suggestion panel with score, model, suggested solution, Apply and Regenerate
- [T1] grading/workspace-question: ?mode=question — question picker in the top bar, one box per student in the row and the chosen student's answer with the grade panel
- [T1] grading/course-scoped-unreleased: /admin/courses/.../tests/seed-test-hidden/grading — the Release ▾ menu open with Release grades… and Release correct answers, both unreleased
- [T1] grading/workspace-photo: a seeded "[grading] Photos" hand-in — one photo with a saved stroke and text mark, the Pen · Circle · Arrow · Text tools, Fit / 100% and the thumbnail strip
- [T1] grading/workspace-narrow: 834 px wide — the top bar on two rows and the grade panel folded into one bottom bar (Score, Feedback, Save & next)
- [T2] grading/workspace-narrow-expanded: the same after tapping Feedback — the full grade panel under the answer
- [T1] grading/workspace-done: a seeded "[grading] Done" test whose only hand-in is graded — the finish panel in place of the grade panel, Release… pinned
- [T2] grading/release-dialog: Release… pressed on the finish panel — "Release grades · [grading] Done" with Whole test / Only chosen students; Release is never pressed
- [T1] grading/empty-roster-unbroken-title: a fresh "[grading]" course and test — 0 students ("No students enrolled in this course yet."), title pasted as one unbroken email-like string, long course name
- [T3] grading/grades-released: the same page after Release Grades — the control is simply gone, with no confirmation anywhere

- [skip] grading/hub-all-caught-up: "All caught up." needs zero tests holding a Submitted student; the seed keeps nine on seed-test-visible (page.tsx:133, 170-172)
- [skip] grading/release-grades-success: the "Grades released ✓" message (grading-forms.tsx:481-484) cannot be photographed — the action revalidates the route and the header drops the whole button (grading/[testId]/page.tsx:82-86) before the client success state paints; captured grading/grades-released instead
- [skip] grading/per-student-release: "Release Grade to Student" needs grades withheld AND a fully graded submission; seed-test-visible shows grades immediately and seed-test-hidden has no submissions (release-grade-for-student.tsx:57-61)
- [skip] grading/ai-auto-grade-result: "Auto-grade with AI" posts to the real model (auto-grade-with-ai-button.tsx:62-68) — not mocked here, so it is never clicked
- [skip] grading/student-not-started: a not-started student is a disabled row in the student picker, so her answers never open
- [T3, not captured] grading/by-question-empty: "No questions on this test yet." on the sandbox test — left out for budget, the page is otherwise identical to grading/empty-roster-unbroken-title

## people — students (src/app/admin/(dashboard)/students/page.tsx, create-student-dialog.tsx)

- [T1] people/students-list-seeded: 16 accounts in the card grid — the many-items case, with several very long seeded names ("Hank Submitted (MC autograded, free-text pending)")
- [T1] people/create-dialog-blank: Create Student dialog just opened, all three fields empty
- [T1] people/create-submitted-empty: Create Student clicked with every field blank — native `required` blocks the post, so the only feedback is Chromium's own bubble (page.tsx has no client-side error copy)
- [T2] people/create-blank-error: fields filled with spaces only (passes `required` + `minLength`), so the server's "All fields are required" refusal renders in the dialog (actions.ts:44)
- [T1] people/create-duplicate-username: username `alice` (a seeded account) — "Username already exists" (auth-service.ts:139)
- [T1] people/create-success-countdown: success banner plus the auto-close countdown, held at its first value by the frozen clock (create-student-dialog.tsx:110)
- [T1] people/students-long-name: list containing a 71-char full name with spaces (`people-longname`)
- [T1] people/students-unbroken-name: list containing an unbroken email-like name and a 48-char unbroken username (`people-khoahoccoban2026.student.university.edu.vn`)

## people — user roles (src/app/admin/(dashboard)/user-roles/page.tsx, role-row.tsx)

- [T1] people/user-roles-list: every account that can sign in, with role badge and the grant/revoke control; includes both stress names and their derived `@lms.internal` emails
- [T1] people/user-roles-own-row-locked: the owner's own row shows the "You" chip and a disabled "Revoke admin" with "You cannot remove your own administrator access." under it (role-row.tsx)

## people — join requests (src/app/admin/(dashboard)/join-requests/page.tsx)

- [T1] people/join-requests-caught-up: Waiting tab with nothing seeded — the "All caught up." empty state, pagination hidden
- [T3] people/join-requests-approved-empty: Approved tab — the neutral "No requests match." empty state (a different string from the same page)

## Not captured

- [skip] people/user-roles-truncated: the "Showing first {limit} of {totalCount}" banner needs 101 sign-in accounts; the bound is a constant, not a UI control (user-role-service.ts:30)
- [skip] people/join-requests-rows / pagination: no join request is seeded and nothing on the admin side can create one — a request is only born from the student-side join flow
- [T3, not captured] granting admin to another account: the action really writes to the shared database, so it is not safe to drive from a tour

## pools (src/app/admin/(dashboard)/pools/page.tsx, src/app/admin/(dashboard)/pools/[poolId]/page.tsx)

Every row this tour creates is prefixed `[pools] `, and `resetOwnFixtures()` deletes exactly those rows before the run — otherwise the empty bank is only capturable once.

### Pools list — /admin/pools

- [T1] pools/list-empty: no pools at all, the "No pools yet" placeholder (page.tsx:74-78)
- [T1] pools/list-one: one pool, "1 pool" / "0 questions" singular counts (page.tsx:39, 58-60)
- [T1] pools/list-many: three pools — a normal name, a long spaced name, an unbroken email-like name — with 3 / 1 / 0 question counts, and one pool with no description (page.tsx:45-72)
- [T1] pools/create-dialog-blank: Create Pool dialog just opened, both fields empty (create-pool-form.tsx:41-67)
- [T2] pools/create-dialog-success: green success banner inside the still-open dialog after a pool is created (create-pool-form.tsx:69-73)

### Pool detail — /admin/pools/[poolId]

- [T1] pools/detail-empty: pool created seconds ago, "0 questions", only the blank Free Text add form ([poolId]/page.tsx:50-86)
- [T1] pools/detail-many-questions: one question of each type, each with its always-expanded edit panel ([poolId]/page.tsx:55-84, pool-question-edit.state.tsx)
- [T1] pools/detail-long-name: pool name is a long Vietnamese phrase with spaces — wraps in the h1 and in the breadcrumb ([poolId]/page.tsx:44, @breadcrumb/pools/[poolId]/page.tsx:35)
- [T1] pools/detail-unbroken-name: pool name is one unbroken email-like string — page scroll width exceeds the viewport here

### Add-question form — /admin/pools/[poolId]

- [T1] pools/add-free-text-filled: Free Text filled, model answer + explanation + an answer-display radio picked (add-pool-question-form.tsx:257-304)
- [T1] pools/add-single-select-filled: Single Select with 3 options, one radio marked correct, remove ✕ buttons showing (add-pool-question-form.tsx:189-243)
- [T1] pools/add-multi-select-filled: Multi Select with 3 options, two checkboxes marked correct
- [T1] pools/add-question-success: immediately after a successful submit — "Question added to pool" banner on screen, form reset, question list revalidated (add-pool-question-form.tsx:317-321)
- [T2] pools/add-question-error: title submitted as whitespace, server validation alert on screen (add-pool-question-form.tsx:323-330, pool-question.schema.ts:20)

### Compose into a test — /admin/courses/[courseId]/tests/[testId]

- [T1] pools/compose-panel-selected: the "Add from question bank" page (…/tests/[testId]/from-bank) listing all three pools in the Pool / Available / Take grid, one ticked with "How many" set to 2, the empty pool's checkbox disabled with its helper line, the "What will be added" aside counting 2 questions above the "Add 2 questions" button (compose-from-pools-form.tsx:192-274, 277-311)
- [T1] pools/compose-success: the "Added 2 questions from the question bank." status line with its "See the test" link, the grid reset to nothing ticked (compose-from-pools-form.tsx:314-321)

### Not captured

- [skip] pools/delete-pool: no UI reaches it — `deletePoolAction` (pools/actions.ts:135) is imported by no component, so a pool cannot be removed from the app at all
- [skip] pools/unauthorized: the error branch needs a non-admin session (actions.ts:44, pool-question-actions.ts:39); the whole admin area is admin-gated, so an admin tour cannot render it
- [skip] pools/creating-pending: the "Creating…"/"Adding…" disabled button (create-pool-form.tsx:65, add-pool-question-form.tsx:312) lasts only as long as the server action; holding it needs request interception, which cannot fake a server action reliably
- [T3] pools/not-found: an unknown poolId renders the generic 404 ([poolId]/page.tsx:34-36) — reachable by editing the URL, but it is the app-wide 404, not a pools screen

## student (src/app/student/(dashboard)/…)

Tour: `e2e/visual/student.tour.ts`. Runs as `visual-student` (Nguyen Thi Phuong Thao),
enrolled in `seed-course-fundamentals`.

`seed-test-visible` is never written to — every pre-submit state on it is reached with
client-only input (typing, ticking, opening the confirm dialog), so it captures the same
on the first run and the tenth. The states that need real writes run against
`[student] Timed drill`, a scratch timed test the tour creates and deletes each run.
`seed-test-hidden` is submitted once and stays submitted; that end state re-renders
identically, so the tour skips the answering steps when it is already there.

### Dashboard and course detail

- [T1] student/dashboard-one-course: the home for one enrolled course — "Hi <name>", the To do list (or "Nothing to do right now."), and the My courses card with its test and to-do counts
- [T1] student/home-empty: the home of a student in no course — "Hi <name>", "You're not in any course yet", the sentence about join links and the three numbered steps, no button (the tour removes the seeded student's enrolments for the snap and puts them back; student/phone-home-empty is the same page at 390x844)
- [T1] student/phone-home: at 390x844 the home in one column — to do rows with the title beside a 44px button and the course and status under them, stacked course cards; whichever sections the seeded student has (no results, so the large newest result, the compact result rows and the full-width "See all N results ›" row are checked by `e2e/student-phone.test.ts`)
- [T1] student/name-menu-open: the top bar's name menu open on the dashboard — @username, "Your name" and "Sign out"; the "Switch school" list shows only for a student in 2+ schools, which the seeded student is not
- [T1] student/phone-menu-sheet: at 390x844 (own `390x844` folder) the phone top bar's menu button open — the bottom sheet with the name, @username and school, My courses, Your name and Sign out; the Switch school list shows only for a student in 2+ schools, which the seeded student is not
- [T1] student/profile: the Your name page — name field pre-filled with the name teachers see, read-only username, how the student signs in, the "Your teacher sees" preview, Save and Cancel
- [T1] student/results: the All results page with four released results, newest release first — breadcrumb "My courses / All results", one row each with score / 100, test name, course and "See result ›" (the tour adds the four results for the snap and removes them)
- [T1] student/course-tests-list: course detail with its subtitle counts, the To do card, and All tests with its filter chips (counts), search box, pinned column header and rows (title with tags and meta, status word, score, one action); includes the long-title scratch test the `tests` tour leaves behind
- [T1] student/phone-course-tests-list: at 390x844 the course page with the "‹ My courses" back link instead of the breadcrumb, chips and search at 44px, rows stacked with no bare "—" score, no pinned column header
- [T1] student/course-empty: a course with no tests — "0 tests", "No tests yet", the sentence about where a new test shows, and "Back to My courses" (the tour adds the course and removes it)

### Taking a test (seed-test-visible, 3 questions, untouched)

- [T1] student/test-not-started: first open — 0 / 3 answered, all three question types in their empty input form (textarea, radios, checkboxes)
- [T1] student/free-text-long-typed: a long answer with spaces plus one unbroken 145-char address typed into the textarea — does the code box keep its minimum height, does the long token scroll inside the box instead of wrapping or widening the page
- [T1] student/mc-options-selected: single-select radio picked and two multi-select boxes ticked, nothing saved yet
- [T1] student/submit-confirm-unanswered: the submit dialog one tap away from a blank submission — "You answered 0 of 3 questions" with all three listed under Not answered

### The timed scratch test (created, driven and deleted by this tour)

- [T2] student/timed-start-gate: the start page a timed test shows before the student begins — question count and types, time limit, timer rules, Start test and Not now
- [T1] student/timed-countdown: exam screen after Start — live countdown above the question. **The number is a capture artifact**: the browser clock is frozen at today's date at 10:00Z while the server stamps `startedAt` from the real clock, so the displayed value is (startedAt + 1500 min − frozen clock), about 1500 minutes plus or minus the real time of day. The 1500-minute limit is deliberate — anything shorter renders a flat 00:00 under the frozen clock. What is real in this shot is the `mm:ss` format never rolling over into hours (countdown.state.tsx:18-22)
- [T1] student/answer-saved-readonly: one answer saved — read-only view with Edit answer, 1 / 1 answered, and the unbroken token running off the right edge of the card
- [T1] student/submit-confirm-all-answered: the submit check's other branch — "You answered 1 of 1 question", no lists
- [T1] student/submitted-waiting: straight after Submit test in the check — the pinned bar (title, course, "Not graded yet" legend, Back to course, one grey box per question), then the "Your test is submitted" notice with Go to My courses above the read-only answers

### Result visibility off

- [T1] student/hidden-test-submitted: `seed-test-hidden` after submitting, with every reveal switch off — the pinned bar of grey boxes, the free-text answer echoed back, and each MC selection rendered as a chip with the answer key scrubbed out

### Not captured

- [skip] student/image-answer: the image-answer question type is real (answer-form.tsx:212-254) but no seeded question uses it — the seed only authors free_text / single_select / multi_select (scripts/seed-test-states.ts:387-409). Reaching it means authoring an image question and uploading a photo through S3
- [skip] student/graded-question: the graded read-only card (graded-question.tsx) needs an admin to grade this student's submission first; the grading tour owns that flow
- [skip] student/redo-banner: the "Your teacher asked you to redo this test" notice (redo-notice.tsx) needs an admin redo request against this student
- [skip] student/practice-reveal: the answer region of a practice question needs `isPractice` on the test (practice-reveal.tsx); practice and a time limit are mutually exclusive, so it cannot share the scratch test

## tests (src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/(tabs)/page.tsx, .../(tabs)/submissions/page.tsx, .../import-ai/page.tsx)

- [T1] tests/detail-empty: brand-new test created through the UI, zero questions — the "No questions yet" tag beside the h1 and the "No questions yet" card with its four ways to add (Write a question, Import with AI, From question bank, Import from a JSON file) under the "Questions (0)" heading and its "Add question" menu button; its h1 is the long name with spaces
- [T1] tests/header-seeded: a test with 4 questions (one per type), 5 enrolled students and 2 waiting hand-ins — h1 with the meta line "4 questions · 1 single choice · 1 multiple choice · 1 written · 1 photo · 2 of 5 submitted", the primary "Grade · 2 waiting" button linking to grading (plain "Grade" at 0 waiting), the release badge and one state-following button beside it ("Release…" while grades can be released, "Release correct answers…" once only they are left, none once everything is out), and the Questions | Submissions | Settings tab strip with Questions current
- [T2] tests/header-zero: a test with no questions or students — "0 questions · 0 of 0 submitted" and a plain "Grade" button
- [T1] tests/readiness-row-mixed: Questions tab of a 14-question test (one-option choice, unmarked choice, written without model answer, choice without explanation, a photo, the rest ready) — the Question outline card with 14 numbered boxes (red for no answer key, amber for no explanation, grey ready, ringed current box), legend "No answer key 3 · No explanation 1 · Ready 10", and the red status lines above it each linking to the first offender
- [T1] tests/readiness-row-pinned: the same test scrolled so the page header is gone — the outline card stuck to the top with the test title on the left and "Back to top" on the right, drop shadow, many wrapped boxes
- [T1] tests/add-free-text-filled: New question dialog on Written answer, every field filled (title, 15-row markdown body, model answer, explanation, "Side-by-side comparison" picked under "How students see their answer")
- [T1] tests/add-single-select-filled: New question dialog on Single choice, 3 option rows (one an unbroken email-like string, one long with spaces), radio marking the correct one, explanation filled
- [T1] tests/add-multi-select-filled: New question dialog on Multiple choice, 3 option rows, two checkboxes ticked, the Grading group (All or nothing / Partial credit), explanation filled
- [T1] tests/add-many-options: New question dialog on Multiple choice grown to 7 option rows via "+ Add option", mixed short/long/unbroken texts, "Remove option" (✕) buttons on every row
- [T2] tests/add-validation-error: Save pressed with a whitespace-only title — the server rejection "Question title is required" shown inside the dialog
- [T1] tests/add-saved: the moment after Save — dialog closed, the Questions tab scrolled to the new "Question 1: …" card, heading "Questions (1)"
- [T1] tests/unbroken-question: a question whose title and body are one pasted email-like string, rendered in the question list and the "Questions (2)" header count
- [T1] tests/settings-practice-saved: the Settings tab with Practice ticked and saved — "Settings saved", time-limit input disabled, header badge "Practice test", the What students can see card with Grades "None on a practice test" and Correct answers "Shown as the student answers" and no Release… button, and the Delete test card beside the form
- [T1] tests/settings-not-released: Settings tab of a test with grades and correct answers hidden and nobody submitted — header badge "Not released" with a "Release…" button beside "Grade", the "What students can see" card with read-only Grades and Correct answers rows each reading "Not released", the sentence "Release the whole test or chosen students when grading is done." and one "Release…" under it, the Delete test card under it
- [T2] tests/release-dialog: the "Release grades · <test>" dialog opened from the header or the card — Whole test or Only chosen students, "Also show correct answers", Cancel and Release; and the "Release the correct answers?" alertdialog ("This cannot be undone. Release the correct answers to every student in this course?") with Cancel and Release
- [T1] tests/settings-released: after both releases — header badge "Released", rows "Released <date>", no release button or sentence anywhere
- [T2] tests/settings-released-to-some: after releasing to some graded students — header badge and Grades row "Released to 1 of 2", "Release…" still offered in the header and the card, Correct answers "Not released"
- [T2] tests/settings-shown-on-submit: grades shown on submit — header badge and Grades row "Shown on submit"; the header and the card each offer "Release correct answers…" with the sentence "Students see their grade on submit. The correct answers go to every student in this course at once."
- [T1] tests/detail-seeded: seed-test-visible on its Questions tab — the header (title, "3 questions · 1 single choice · 1 multiple choice · 1 written · n of N submitted", Grade button), the Questions | Submissions | Settings tabs, the Question outline row, "Questions (3)" with the Teacher | Student view toggle and Add question menu, then each question as the student card with read-only options and the thin "Only you see this" strip underneath (Answer key, "n students answered", Edit, Delete, Explanation or the amber "No explanation" prompt with Add explanation)
- [T1] tests/submissions-seeded: the Submissions tab of a test with a Waiting student (Grade button, "Submitted today", choice score, "x of y graded", Total "—"), a Graded student (Review button, Total, "Students see"), a Still writing student ("x of n answered", no button) and a Not started student; a student with an open redo reads "Redo requested" (own chip, shown only while someone has one, and group between Still writing and Not started) with dashes in Choice, Written & photo and Total, the note "Grades kept until the redo is handed in", what she can really open under Students see, no button and a disabled tick box; footnote under the table. While grades are hidden each row has a tick box before the name (enabled only for a Graded student whose grade is hidden), the column header has "Select all graded students", and the pinned block has a "Release to selected" button (disabled until a box is ticked)
- [T1] tests/submissions-selected: the same tab with two Graded students ticked — "2 selected" and an enabled "Release to selected" in the pinned block, the header box part-ticked; after releasing, "Released to 2 students." in the same place and the released rows reading "Grade" with disabled boxes; at 390 px the select-all box sits at the left of that row
- [T1] tests/submissions-many-students: the same tab with more than 10 enrolled students — group bars "Waiting · n / Graded · n / Still writing · n / Redo requested · n (only when someone has one) / Not started · n" with "oldest submission first" on the first two; also a 390 px phone view where each row stacks under the name
- [T2] tests/submissions-practice: a practice test's hand-in reads "Submitted", dashes in the score columns, "Answers as they go", no button
- [T3] tests/submissions-long-name: a student with a long or unbroken name and username wrapping in the Student column
- [T1] tests/submissions-by-question: the "By question" card above the Submissions table — "Across the n submitted students · n answers waiting", a "Grade by question" link, wrapping number boxes (green auto-graded, green all graded or no answers yet, amber waiting or mixed) and the legend "Auto-graded n / All answers graded n / Questions with answers waiting n" (a state with no questions is left out)
- [T2] tests/submissions-by-question-hidden: a test nobody has handed in, and a practice test, show the table with no strip
- [T3] tests/submissions-by-question-many-questions: a test with 40+ questions wrapping onto several box rows, and the strip at 390 px
- [T1] tests/import-ai-initial: the AI import page before any file is chosen (header, intro and the Document card with "No file chosen"; the review list renders nothing)
- [T2] tests/import-ai-review: after a real PDF upload — the Document card with its "Read · 1 question" badge, the mocked provider's canned single free-response draft, and the Import card pinned beside it (When importing selector, Import questions button)

Not captured:

- [T3] tests/add-image-answer: the dialog's Photo answer type is reachable, but its panel is a strict subset of the Written answer panel (title + question text + pictures, question-edit.state.tsx) — dropped to stay inside the state budget.
- [T2] tests/edit-confirm-dialog: the "Confirm your change" gate (question-edit.state.tsx:513-538) only renders when a question already has answers, i.e. only on seeded questions. Driving Save there would write to shared seeded rows if the gate ever misfired, so it is left to a tour that owns its own answered data.

