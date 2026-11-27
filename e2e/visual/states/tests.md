## tests (src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/(tabs)/page.tsx, .../import-ai/page.tsx)

- [T1] tests/detail-empty: brand-new test created through the UI, zero questions — the "No questions yet" tag beside the h1 and the "No questions yet" card with its four ways to add (Write a question, Import with AI, From question bank, Import from a JSON file) under the "Questions (0)" heading and its "Add question" menu button; its h1 is the long name with spaces
- [T1] tests/add-free-text-filled: New question dialog on Written answer, every field filled (title, 15-row markdown body, model answer, explanation, "Side-by-side comparison" picked under "How students see their answer")
- [T1] tests/add-single-select-filled: New question dialog on Single choice, 3 option rows (one an unbroken email-like string, one long with spaces), radio marking the correct one, explanation filled
- [T1] tests/add-multi-select-filled: New question dialog on Multiple choice, 3 option rows, two checkboxes ticked, the Grading group (All or nothing / Partial credit), explanation filled
- [T1] tests/add-many-options: New question dialog on Multiple choice grown to 7 option rows via "+ Add option", mixed short/long/unbroken texts, "Remove option" (✕) buttons on every row
- [T1] tests/header-seeded: a test with 4 questions (one per type), 5 enrolled students and 2 waiting hand-ins — h1 with the meta line "4 questions · 1 single choice · 1 multiple choice · 1 written · 1 photo · 2 of 5 submitted", the primary "Grade · 2 waiting" button linking to grading (plain "Grade" at 0 waiting), the release badge and Release… button beside it, and the Questions | Submissions | Settings tab strip with Questions current
- [T2] tests/header-zero: a test with no questions or students — "0 questions · 0 of 0 submitted" and a plain "Grade" button
- [T1] tests/readiness-row-mixed: Questions tab of a 14-question test (one-option choice, unmarked choice, written without model answer, choice without explanation, a photo, the rest ready) — the Question outline card with 14 numbered boxes (red for no answer key, amber for no explanation, grey ready, ringed current box), legend "No answer key 3 · No explanation 1 · Ready 10", and the red status lines above it each linking to the first offender
- [T1] tests/readiness-row-pinned: the same test scrolled so the page header is gone — the outline card stuck to the top with the test title on the left and "Back to top" on the right, drop shadow, many wrapped boxes
- [T2] tests/add-validation-error: Save pressed with a whitespace-only title — the server rejection "Question title is required" shown inside the dialog
- [T1] tests/add-saved: the moment after Save — dialog closed, the Questions tab scrolled to the new "Question 1: …" card, heading "Questions (1)"
- [T1] tests/unbroken-question: a question whose title and body are one pasted email-like string, rendered in the question list and the "Questions (2)" header count
- [T1] tests/settings-practice-saved: Test Settings with Practice ticked and saved — "Settings saved", time-limit input disabled with its alternate helper text
- [T1] tests/detail-seeded: seed-test-visible on its Questions tab — the header (title, "3 questions · 1 single choice · 1 multiple choice · 1 written · n of N submitted", Grade button), the Questions | Submissions | Settings tabs, the Question outline row, "Questions (3)" with the Teacher | Student view toggle and Add question menu, then each question as the student card with read-only options and the thin "Only you see this" strip underneath (Answer key, "n students answered", Edit, Delete, Explanation or the amber "No explanation" prompt with Add explanation)
- [T1] tests/import-ai-initial: the AI import page before any file is chosen (picker only; the review list renders nothing)
- [T2] tests/import-ai-review: after a real PDF upload — the mocked provider's canned single free-response draft, APPEND/REPLACE selector, and Import button

Not captured:

- [T3] tests/add-image-answer: the dialog's Photo answer type is reachable, but its panel is a strict subset of the Written answer panel (title + question text + pictures, question-edit.state.tsx) — dropped to stay inside the state budget.
- [T2] tests/edit-confirm-dialog: the "Confirm your change" gate (question-edit.state.tsx:513-538) only renders when a question already has answers, i.e. only on seeded questions. Driving Save there would write to shared seeded rows if the gate ever misfired, so it is left to a tour that owns its own answered data.
