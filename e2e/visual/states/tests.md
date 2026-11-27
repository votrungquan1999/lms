## tests (src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/(tabs)/page.tsx, .../import-ai/page.tsx)

- [T1] tests/detail-empty: brand-new test created through the UI, zero questions — "No questions yet" plus the whole authoring column; its h1 is the long name with spaces
- [T1] tests/add-free-text-filled: Add Question on Written answer, every field filled (title, 15-row markdown body, model answer, explanation, per-question reveal radio)
- [T1] tests/add-single-select-filled: Add Question on Single choice, 3 option rows (one an unbroken email-like string, one long with spaces), radio marking the correct one, explanation filled
- [T1] tests/add-multi-select-filled: Add Question on Multiple choice, 3 option rows, two checkboxes ticked, explanation filled
- [T1] tests/add-many-options: Multiple choice grown to 7 option rows via "+ Add Option", mixed short/long/unbroken texts, remove (✕) buttons on every row
- [T1] tests/header-seeded: a test with 4 questions (one per type), 5 enrolled students and 2 waiting hand-ins — h1 with the meta line "4 questions · 1 single choice · 1 multiple choice · 1 written · 1 photo · 2 of 5 submitted", the primary "Grade · 2 waiting" button linking to grading (plain "Grade" at 0 waiting), the release badge and Release… button beside it, and the Questions | Submissions | Settings tab strip with Questions current
- [T2] tests/header-zero: a test with no questions or students — "0 questions · 0 of 0 submitted" and a plain "Grade" button
- [T1] tests/readiness-row-mixed: Questions tab of a 14-question test (one-option choice, unmarked choice, written without model answer, choice without explanation, a photo, the rest ready) — the Question outline card with 14 numbered boxes (red for no answer key, amber for no explanation, grey ready, ringed current box), legend "No answer key 3 · No explanation 1 · Ready 10", and the red status lines above it each linking to the first offender
- [T1] tests/readiness-row-pinned: the same test scrolled so the page header is gone — the outline card stuck to the top with the test title on the left and "Back to top" on the right, drop shadow, many wrapped boxes
- [T2] tests/add-validation-error: submitted with a whitespace-only title — the server rejection "Question title is required" is on screen
- [T1] tests/add-success-banner: the moment after a successful submit — green "Question … added successfully" banner on screen, form remounted blank
- [T1] tests/unbroken-question: a question whose title and body are one pasted email-like string, rendered in the question list, the header count, and the success banner
- [T1] tests/settings-practice-saved: Test Settings with Practice ticked and saved — "Settings saved", time-limit input disabled with its alternate helper text
- [T1] tests/detail-seeded: seed-test-visible on its Questions tab — the header (title, "3 questions · 1 single choice · 1 multiple choice · 1 written · n of N submitted", Grade button), the Questions | Submissions | Settings tabs, the Question outline row, "Questions (3)" with the Teacher | Student view toggle and Add question menu, then each question as the student card with read-only options and the thin "Only you see this" strip underneath (Answer key, "n students answered", Edit, Delete, Explanation or the amber "No explanation" prompt with Add explanation)
- [T1] tests/import-ai-initial: the AI import page before any file is chosen (picker only; the review list renders nothing)
- [T2] tests/import-ai-review: after a real PDF upload — the mocked provider's canned single free-response draft, APPEND/REPLACE selector, and Import button

Not captured:

- [skip] tests/add-grading-strategy: no grading-strategy control exists to photograph. `mcGradingStrategy` is schema-only on this form (test-question.schema.ts:47-49) and always lands as the default (actions.ts:265); question-list.tsx:147-151 only *displays* it. Nothing in src/ renders a control for it.
- [T3] tests/add-image-answer: the 4th sidebar type is reachable, but its panel is a strict subset of the free-text panel (title + body + media, add-question-form.tsx:282-335) — dropped to stay inside the state budget.
- [T2] tests/edit-confirm-dialog: the "Confirm your change" gate (question-edit.state.tsx:513-538) only renders when a question already has answers, i.e. only on seeded questions. Driving Save there would write to shared seeded rows if the gate ever misfired, so it is left to a tour that owns its own answered data.
