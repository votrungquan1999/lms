## pools (src/app/admin/(dashboard)/pools/page.tsx, src/app/admin/(dashboard)/pools/[poolId]/page.tsx)

Every row this tour creates is prefixed `[pools] `, and `resetOwnFixtures()` deletes exactly those rows before the run — otherwise the empty bank is only capturable once.

### Pools list — /admin/pools

- [T1] pools/list-empty: no pools at all, the "No pools yet" placeholder (page.tsx:54-58)
- [T1] pools/list-one: one pool: the subtitle reads "1 pool · reusable questions you can draw into any test", the table title "Pools (1)", and the row shows the "No questions yet" badge (page.tsx:30-33, 40-48, pools-table.ui.tsx:63-67)
- [T1] pools/list-many: three pools — a normal name, a long spaced name, an unbroken email-like name — with "3 questions" / "1 question" / "No questions yet", an Open button on each row, and one pool with no description (page.tsx:40-48, pools-table.ui.tsx:57-95)
- [T1] pools/create-dialog-blank: "New pool" dialog just opened, Name and Description (optional) empty (create-pool-form.tsx:48-111)
- [T2] pools/create-dialog-success: green success banner inside the still-open dialog after a pool is created (create-pool-form.tsx:113-117)

### Pool detail — /admin/pools/[poolId]

- [T1] pools/detail-empty: pool created seconds ago, subtitle ends "· 0 questions", the "No questions yet" line, and the blank Written answer "Add question" card reading "It becomes Question 1 in <pool>." ([poolId]/page.tsx:56-72, 128-136)
- [T1] pools/detail-many-questions: one question of each type, the sticky strip with one numbered box per question and the legend (No answer key, No explanation, Ready), then each question previewed like the student card with its "Answer key · only teachers see this" strip and Edit and Delete buttons ([poolId]/page.tsx:76-122, pool-teacher-strip.ui.tsx, pool-question-edit.state.tsx)
- [T1] pools/detail-long-name: pool name is a long Vietnamese phrase with spaces — wraps in the h1 and in the breadcrumb ([poolId]/page.tsx:60-62, @breadcrumb/pools/[poolId]/page.tsx:40)
- [T1] pools/detail-unbroken-name: pool name is one unbroken email-like string — page scroll width exceeds the viewport here

### Add-question form — /admin/pools/[poolId]

- [T1] pools/add-free-text-filled: Written answer filled, model answer + explanation + the "Side-by-side comparison" radio picked (add-pool-question-form.tsx:339-380)
- [T1] pools/add-single-select-filled: Single choice with 3 options, one radio marked correct, remove ✕ buttons showing (add-pool-question-form.tsx:227-296)
- [T1] pools/add-multi-select-filled: Multiple choice with 3 options, two checkboxes marked correct
- [T1] pools/add-question-success: immediately after a successful submit — "Question added to pool" banner on screen, form reset, question list revalidated (add-pool-question-form.tsx:404-408)
- [T2] pools/add-question-error: title submitted as whitespace, server validation alert on screen (add-pool-question-form.tsx:410-417, pool-question.schema.ts:20)

### Compose into a test — /admin/courses/[courseId]/tests/[testId]

- [T1] pools/compose-panel-selected: the "Add from question bank" page (…/tests/[testId]/from-bank) listing all three pools in the Pool / Available / Take grid, one ticked with "How many" set to 2, the empty pool's checkbox disabled with its helper line, the "What will be added" aside counting 2 questions above the "Add 2 questions" button (compose-from-pools-form.tsx:192-274, 277-311)
- [T1] pools/compose-success: the "Added 2 questions from the question bank." status line with its "See the test" link, the grid reset to nothing ticked (compose-from-pools-form.tsx:314-321)

### Not captured

- [skip] pools/delete-pool: no UI reaches it — `deletePoolAction` (pools/actions.ts:135) is imported by no component, so a pool cannot be removed from the app at all
- [skip] pools/unauthorized: the error branch needs a non-admin session (actions.ts:44, pool-question-actions.ts:39); the whole admin area is admin-gated, so an admin tour cannot render it
- [skip] pools/creating-pending: the "Creating…"/"Adding…" disabled button (create-pool-form.tsx:108, add-pool-question-form.tsx:395) lasts only as long as the server action; holding it needs request interception, which cannot fake a server action reliably
- [T3] pools/not-found: an unknown poolId renders the generic 404 ([poolId]/page.tsx:34-36) — reachable by editing the URL, but it is the app-wide 404, not a pools screen
