# Revamp stage 4: people pages, owner pages, teacher login, results PDF and question bank

Living spec for stage 4 of the LMS revamp. It describes the code on branch `feat/revamp-stage-4` (17 behavior commits on base `265cd4f8`, the tip of `feat/revamp-stage-3`; not pushed, no PR yet).

- The behaviors below restate what the code does, so this file stands alone. The stage's decision log lives in the workspace `tmp/revamp-stage-4/DECISIONS.md` (not committed).
- "Teacher" in the UI is the school-admin role in code. "Owner" is the platform owner who sees the owner pages (User roles, Schools).
- Stage 4 gives the last teacher-side list pages the stage-1 look inside the existing shell: the Students page, Join requests, the owner's User roles and Schools pages, the teacher login page, the student results PDF, and the Question bank list and pool page.
- Every page already existed and worked. The change is look, wording and order, plus four small new behaviors: student search and paging, "a student's account never offers Make admin", a locked own row on User roles, and plain status words in the PDF.
- No stored data changes. No new collections or fields; one new index, on question bank pool counts.
- The branch sits on stage 3's tip, because the question bank pages share files with stage 3 (pool readiness, the read-only option list, the question editor). If stage 3 rewrites its history again, this branch rebases onto it.
- Student pages, the grading pages and the test page are unchanged. Stage 4 edits two of stage 3's files: the readiness helper `src/lib/question-readiness.ts` (it also accepts pool questions) and `ReadOnlyOptions` (an optional "mark the correct options" prop). The pool page also reuses stage 3's question readiness strip, imported where it lives.

## Status

- All 17 behaviors done, one commit each (see [Commits](#commits)).
- Behaviors 1-5 are the Students page, 6-7 Join requests, 8-10 User roles, 11-12 Schools, 13 teacher login, 14 the PDF, 15-17 the Question bank.
- Final check at the tip: see [Verification](#verification).
- Open items are listed at the end under [Open items](#open-items).

## Behaviors

### 1. Students page: rows A to Z

- `/admin/students` lists the school's students as rows inside one card titled "All students (n)". Each row shows initials, the name, "@username" and "n courses enrolled" ("1 course enrolled" for one).
- The subtitle reads "N students registered in <school name>" ("1 student" for one). It always holds the school's total.
- Rows are sorted by name in the Vietnamese alphabet, ignoring case, then by id, so the order never changes between loads. Đ sorts as its own letter after D (Đức comes after Dung), and Ă and Â come after A, Ê after E, Ô and Ơ after O, Ư after U. Search matching is separate and unchanged.
- A school with no students at all shows "No students yet" with "Create your first student account to get started." and an Add student button, in place of the list.
- The course counts for the students on screen come from one bulk read of enrollments, limited to this school's courses. It replaces one set of lookups per student.
- "All students (n)" is plain title text, not a heading tag, so "Students" stays the page's only heading.
- The shared `Initials` circle draws the first character of the first and last word of the name, uppercase, whatever the character is. One word gives one character, and a blank name gives an empty circle.

### 2. Adding students from the header buttons

- The page shows no card describing the ways to add students; the three header buttons are the only place they appear.
- The page has no footnote under the list about how names are chosen or how students sign in.

### 3. Search

- A search box above the list searches by name or by "@username". It is a GET form, so the search sits in the address as `?q=` and survives a reload, back and sharing.
- The query is matched as one whole phrase against the name and against "@" plus the username, ignoring accents and case. Only spaces around the query are trimmed; no "@" is removed: "an" finds both names and usernames, "@an" narrows to usernames.
- The box shows at every school size.
- While a search is active, "All students (n)" and the pager's "of N" count the matching students across all pages. The subtitle keeps the school total.
- The box carries the hint "Search by name or @username"; no note sits under it.
- A search with no match shows "No students match".
- A new search always starts on page 1.
- Adding a student from a dialog leaves the search in the address.

### 4. 50 students per page

- The list shows 50 students at a time with a range line such as "1–50 of 220", numbered page buttons and Previous / Next. The page number sits in the address as `?page=`. Default values (`q` empty, page 1) are left out of the address.
- A page number past the end shows the last page; a number below 1, or a value with no leading digits, shows page 1.
- Each numbered link is named "Page N", and the current one carries `aria-current="page"`. At the first or last page, Previous or Next is plain text marked `aria-disabled`, not a link.
- With one page the whole pager row, range line included, is hidden.
- Course counts are read only for the 50 students on screen.
- The table header stays pinned while the page scrolls (from medium screens up; it is hidden on phones).

### 5. Add-student buttons

- The three ways read "+ Add student" (a plus icon and the words), "Add existing student" and "Import from file".
- The dialogs behind them keep their fields, refusal messages and import steps. The import dialog is titled "Import students from file"; its intro line "Upload a CSV or Excel file to create many students at once." is hidden once the import has finished.
- The import result lists each created student by name with "@username" under it, and says "Added to <course titles>." when courses were picked and at least one student was created.
- Each dialog answers a lost login with the signed-out message (see the visual-QA spec's "Forms Keep What Was Typed") and keeps what was typed.

### 6. Join requests: rows

- `/admin/join-requests` lists requests as rows in one card: initials, the student's name and "@username wants to join <course>". The course name links to that course's Students tab (`/admin/courses/<courseId>/students`).
- The page has no subtitle under "Join Requests". Status chips and 10 rows per page work as before; the order, the paging and the sidebar badge rule are unchanged.
- Only a waiting request offers Approve and Reject. Approved and Rejected rows show no action and no extra text.
- An empty Waiting tab reads "All caught up."; an empty Approved or Rejected tab reads "No requests match."

### 7. Approve and Reject from the row

- Each button is named after the student: "Approve <name> (@username)" and "Reject <name> (@username)". The name stays the same while the request is being sent; the visible text changes to "Approving..." and "Rejecting..." and the button is disabled.
- The course's own Students tab uses the same buttons and the same names.
- Approving enrolls the student and drops the sidebar count, as before. The page then shows "<name> is in the course now.", on both Join requests and the course's Students tab, and the line stays after the row has left the list.
- Pressing Approve again on a request that is already approved stays a quiet retry; there is no "already handled" message.
- A lost login shows the signed-out message under the buttons, with a "Sign in" link that opens `/admin/login` in a new tab.
- The course Students tab's request rows read "Asked <time ago>".

### 8. User roles: account rows

- `/admin/user-roles` (owner only) lists accounts by email as rows in one card titled "Accounts (n)": initials, name, email and an Admin or Student badge. An admin's badge also names the schools they run, sorted by name: "Admin · Acme, Zeta". "n" counts the rows on screen.
- The page has no subtitle under "User Roles". The schools for every row come from one membership read, not one lookup per row.
- Past 100 accounts the page lists the first 100 and says "Showing first 100 of N accounts." under the title.
- A non-owner still gets the forbidden page.
- A refused Make admin or Revoke admin shows its message in that row (role "alert").
- An Admin row's button reads "Revoke admin (all schools)" and asks first: "Revoke admin for <email>?" with "They lose admin access to all their schools: <schools>." ("They lose admin access to all their schools." when they have none), Cancel and a red "Revoke admin". Only the confirm sends the revoke.

### 9. Student accounts cannot be made admin

- A row that is not Admin and has a student profile shows "Student account · can't be an admin" in place of a Make admin button.
- A Google account with no student profile keeps Make admin.
- An Admin row always offers "Revoke admin (all schools)", even if it also has a student profile, so a legacy admin can still be corrected.
- The page learns which rows are students from one bulk read of the school directory by account id, not one lookup per row. A student is found by having a student profile, not by the look of the email, because students who joined with Google have real emails.
- The server refusal "a student account cannot be an admin" is unchanged; the page now just avoids offering the click.

### 10. The owner's own row is locked

- The signed-in owner's own row shows a "You" chip and a disabled "Revoke admin (all schools)" button.
- Under the row, a full-width line says "You cannot remove your own administrator access." The button points to that line as its description. The line lines up with the name.
- The page compares the session's account id and the row's id in lowercase, as the server does.
- The server still refuses a self-revoke.
- Past the 100-row cap the owner's own row gets nothing extra.

### 11. Schools page: left column and empty right panel

- `/admin/schools` (owner only) shows the heading "Schools" above two columns, with no subtitle. On the left, a "Create school" card (name and slug) and an "All schools (n)" list sorted A to Z, each item showing the school's name and slug. On the right, the line "Pick a school to see its admins".
- Schools are sorted by name with English collation (case ignored), then by the school's own id, so the order is stable.
- An empty list reads "All schools (0)" with "No schools yet.".
- Creating a school opens that school's page (`/admin/schools/<schoolId>`), and the new school shows in the left list. A refused create keeps the typed name and slug.
- Each list item keeps its `school-row-<id>` test id.

### 12. A school's page

- `/admin/schools/<schoolId>` keeps the left list with that school highlighted (`aria-current="page"`), without the Create school card. The right side shows the school's name and slug, then the Add admin form, then "Admins (n)" with initials, name, email and "Remove from this school" for each admin.
- The Add admin picker opens on "Pick an account" with nothing chosen, and never offers an account that has a student profile.
- "Remove from this school" asks first: "Remove <email> from <school>?" with "They lose access to <school> only.", Cancel and a red "Remove". Only the confirm sends the removal.
- An empty roster reads "Admins (0)" with "No admins yet." under it, with the Add admin form above.
- When every one of the first 100 accounts is already a member, the picker shows "No accounts left to add." and a disabled Add admin button. The sentence stays as it is even though the picker only offers the first 100 accounts; "Showing first 100 of N accounts." under the school name explains the cap.
- The owner's own row on a school's Admins list has no "You" chip and keeps "Remove from this school" enabled; removing one's own membership only loses that school's pages and can be added back from the same page.
- Both addresses keep working, so old links still open.

### 13. Teacher login page

- The signed-out `/admin/login` uses the sign-in look: a header "STEM Venture" that links home, the title "Teacher sign in", the line "Sign in with your Google account to manage students and courses.", a full-width "Sign in with Google" button with the Google logo, and the footer "Student? Student sign in" (a link to `/student/login`). The tab title is "Teacher sign in — STEM Venture".
- The Google button always shows Google's account chooser. A cancelled or failed Google sign-in returns to `/admin/login?error=google`, which shows "Google sign-in didn't finish. Please try again." above the button; a sign-in that cannot start shows "Google sign-in didn't start. Try again."
- A signed-in admin is sent to the waiting link (`?next=`, a page under `/admin/`) or `/admin/grading`; a signed-in student to `/student/dashboard`.
- A signed-in account that has no record in this school sees "Account not set up" with "<signed-in email> isn't set up for this school yet." and a "Sign out and use another account" button that returns to `/admin/login`.
- The logout button takes an optional label and landing page; its defaults stay "Sign Out" and `/`.

### 14. Results PDF: plain status words

- The student results PDF prints "Not started", "In progress", "Submitted — waiting for grades" and "Graded" instead of code names such as `not_started`.
- The score word "Pending" stays, so a student who has not started reads "Overall score: Pending".

### 15. Question bank list

- `/admin/pools` is titled "Question bank". The subtitle reads "N pools · reusable questions you can draw into any test". When there are pools, a footnote says how to use a pool: open a test and choose Add question, then From question bank.
- Pools show as table-card rows under the card title "Pools (n)": name, description, "n questions" or a "No questions yet" badge, and an Open link named "Open <pool name>" (an accessible name, so the pool's name text appears once on the page). The name is also a link, and the whole row is clickable.
- A school with no pools shows "No pools yet. Click "New pool" to create one." in place of the table and the footnote.
- Question counts come from one aggregate read for all pools, which ignores deleted questions and is limited to the school.
- Pools are sorted newest first as before, with the pool id as a final tie-break.
- The "New pool" button opens the dialog "New pool" with Name, "Description (optional)", Create and Cancel. The refusal for an empty name is unchanged ("Pool name is required").
- The list page shows no breadcrumb; a pool page's breadcrumb starts with "Question bank".

### 16. Pool page: readiness strip

- A pool page with questions shows a sticky strip of one box per question, with the test page's words: red "No answer key", amber "No explanation", grey "Ready", in a legend such as "No answer key 3 / No explanation 1 / Ready 1". A choice question with fewer than 2 options counts as red.
- A box jumps to its question card. Once the page has scrolled past the strip's own spot and it is pinned, it also shows the pool name and a "Back to top" link.
- The strip is the one used on the test page, imported in place; the readiness helpers now take a test question or a pool question.
- The subtitle shows the question count next to the description on one line.
- A pool with no questions shows no strip and no legend, only "No questions yet" and the add form.
- Boxes number questions by their stored number, so a deleted question leaves a gap (as on the test page).

### 17. Pool question cards, key strip, Add question form

- Each pool question card shows a teacher strip with no visible heading (its accessible name is "Only you see this"). Above the strip, a choice question's options carry a "Correct" mark on each right answer; the strip adds a "Correct:" line with the right options' text (a choice question with no option marked shows no "Correct:" line). Multiple choice adds "Grading: All or nothing" or "Partial credit". Written questions show "Model answer:". Explanation shows as "Explanation: …". A blank model answer or explanation reads "None yet". Written questions add "How students see their answer: …", with the shared "Use test setting" for the inherit choice.
- Edit and Delete stay in each card's header.
- The "Add question" card at the end has no line saying where the question lands and no description under the type. Its title field is labelled "Question title", and the written-answer field is labelled "Model answer". The question types keep their sidebar buttons.
- The pool header has "+ Add question" (a plus icon named "Add question") that jumps to that form.
- The form keeps its pinned-strip offset, so the title is not hidden under the strip.

## Access

- Students, Join requests and Question bank pages need a school-admin session and read only the session's school. The teacher login page needs no session; a signed-in admin or student is redirected away from it. User roles and Schools need the owner session, and a non-owner gets the forbidden page.
- No server rule changed. The refusals stay: a student account cannot be made admin, an owner cannot revoke their own admin access, only a waiting request can be approved or rejected, and each action's posted fields.
- `createSchoolAction` also refreshes the open school pages.

## Data rules

- No new collections. Every design field maps to a stored one. One new index, `{schoolId, poolId}` on `pool_question`, serves the pool counts.
- New reads: `EnrollmentService.countEnrollmentsByStudents` (course counts for a list of students, school courses only), `SchoolDirectory.findAuthUserIdsWithStudentProfile` (which of a list of accounts have a student profile; empty input returns an empty list with no query), `PoolQuestionService.countByPoolIds` (live questions per pool, one aggregate). `VisibleCourseJoinRequest` gains `courseId`.
- `SchoolService.listSchools` sorts by name (English collation), then by id. `QuestionPoolService.listPools` ends its order with the id.
- The Students list still loads the whole school's list from the service and filters and slices it in the page; there is no new query for search or paging.

## Key files

Path short forms: `D/` = `src/app/admin/(dashboard)/`.

- Students: `D/students/page.tsx`, `students-table.ui.tsx`, `students-search.ui.tsx`, `students-pager.ui.tsx`, `href.ts` (address builder that leaves out defaults), the two add dialogs `create-student-dialog.tsx` and `bulk-import-dialog.tsx`.
- Shared: `src/components/initials.tsx`.
- Join requests: `D/join-requests/page.tsx`, `join-request-row.tsx`, `approve-reject-buttons.tsx`, `approved-notice.state.tsx`, `D/courses/[courseId]/(tabs)/join-requests-card.tsx`, `src/lib/course-join-request-service.ts`.
- User roles: `D/user-roles/page.tsx`, `role-row.tsx`, `user-roles-page.type.ts`, `src/lib/school-directory.ts`.
- Schools: `D/schools/page.tsx`, `schools-columns.ui.tsx`, `create-school-form.tsx`, `actions.ts`, `D/schools/[schoolId]/page.tsx`, `add-school-admin-form.tsx`, `school-admin-row.tsx`, `src/lib/school-service.ts` (`listSchoolsForUsers` for the User roles badge).
- Teacher login: `src/app/admin/login/page.tsx`, `google-sign-in-button.tsx`, `src/components/sign-in-card.tsx`, `src/app/logout-button.tsx`.
- PDF: `src/lib/results-report-pdf.tsx`.
- Question bank: `D/pools/page.tsx`, `pools-table.ui.tsx`, `create-pool-form.tsx`, `D/pools/[poolId]/page.tsx`, `pool-teacher-strip.ui.tsx`, `add-pool-question-form.tsx`, `src/lib/question-readiness.ts`, `src/lib/pool-question-service.ts`, `src/lib/question-pool-service.ts`.
- E2E: `e2e/people-layout.test.ts`, `pool-layout.test.ts`, `pool-compose-flow.test.ts`; visual tours `e2e/visual/people.tour.ts` and `pools.tour.ts` with their state lists under `e2e/visual/states/`.
- Unit tests sit in each page's `__tests__/` folder and beside the services.

## Commits

On base `265cd4f8`, in build order:

- 1 `ac0e4513` Students rows A to Z
- 2 `b27a7978` Ways to add students card
- 3 `3b1d5440` search
- 4 `2bacf3d5` 50 per page
- 5 `bc6d57fd` add-student button labels
- 6 `15bde895` Join requests rows
- 7 `4eb86190` Approve and Reject named after the student
- 8 `cdcf763a` User roles rows
- 9 `33624a5c` student account sentence
- 10 `4dd5f7c0` own row locked
- 11 `fa730980` Schools left column
- 12 `7fe7ae3a` a school's page
- 13 `769aa98a` teacher login
- 14 `5063403e` PDF status words
- 15 `0dfaed27` question bank table
- 16 `4a83643d` pool readiness strip
- 17 `234e754f` pool key strip and Add question form

## Verification

- Test level: vitest page tests on a real local MongoDB for the server pages, and Playwright e2e against a real Next dev server where a browser is the point (layout overflow, clicks that post, a disabled control, scroll tracking).
- E2E runs used port 3027, database `lms_e2e_stage4` and dist folder `tmp/next-e2e-stage4`, so they never share a port, database or build folder with another stage's run.
- Quality checkpoints after behaviors 1-5, 6-7, 8-10, 11-12, 13-14 and 15-17; findings were folded into their behavior commits.
- Conformance: each of the 17 behaviors was judged to match the plan; only minor test gaps were found, then closed.
- Adversarial review: 71 risks were listed before building; 70 hold. The one that does not is the quiet retry of approving an already-approved request (see [Open items](#open-items)), which the owner kept.
- Mutation pass: 25 mutants, 21 killed, 4 survived. Two PDF word swaps and a changed "No explanation" tone got tests that kill them. One survivor (trimming the Students search text) is equivalent, because the match trims anyway. No change.
- Final check: one `pnpm test` over the stage's files, 30 files and 277 tests passed; the nine touched e2e specs, 56 passed, 0 failed; `tsc --noEmit` passes at every one of the 17 commits; lint reports only three format errors in `.claude/hooks/*.mjs`, outside stage 4. After the last test-only fold, the 10 touched test files (88 tests) pass.
- Reachability: `/admin/students`, `/admin/join-requests`, `/admin/user-roles`, `/admin/schools`, a school page, `/admin/pools` and a pool page return 200; `/admin/login` renders signed out; a school created from its own page shows in the left list without a reload.
- Visual tours: pools and people, 27 passed, 0 failed, and every screenshot was looked at. The tour files and state lists were updated to the new words.

## Open items

- **Approving an already-approved request is a quiet retry (kept on purpose).** A second Approve on a request that is already approved does not refuse; it repeats the approval. This is older behavior the owner chose to keep.
- **"No accounts left to add." can appear while more accounts exist (kept on purpose).** The school picker offers the first 100 accounts only, so when all of them are members the line shows even if the school list has more.
- **The entry tour expects `/redirect` to answer 500, which now answers 200.** The route code is identical at stage 3's tip and here, so the stale expectation predates stage 4; not edited.
- **The tour state lists name some removed states.** The pools list was rewritten; other lists may still carry older names. Not stage 4 behavior.
- **The Students footnote about "Your name" / "Set by you" is left out.** It would describe a nickname field that does not exist yet.
- **User roles shows no "Signed in with Google" note.** The owner chose a row with email and badge only.
- **Question numbers on the pool page follow the stored number.** After a delete the card and strip box show the gap, the same as the test page.
