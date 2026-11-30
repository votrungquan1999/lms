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
