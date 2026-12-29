# Chem Dula - group paper workspaces

Students work inside their assigned groups. Every group provides **Overall**, **Part I**, **Part II**, **Top Performers**, and **Exams**. Results from online and physical papers use the same charts and group-scoped comparisons.

## Run locally

Configure `DATABASE_URL` or `DATABASE_URL_UNPOOLED` in `.env.local`, install dependencies, run `npm run db:migrate`, then `npm run dev`. Development uses `.next-dev`; production builds and `npm start` use `.next`, so building cannot replace the running dev server's chunks.

## Teacher workflow

1. Create groups in **Groups** and assign students on **Students**. A student can belong to several groups.
2. Open **Papers & exams** and use **Include Part I** and **Include Part II** to choose either part or both. At least one part is required. Configure each included part independently as **online** or **physical**, with its own opening and closing time. Assign one or more groups and a date. Maximum marks are read-only in setup. Existing maximums are preserved. Online Part I follows its question total until attempts or marks exist; it then keeps that marking scale. A Part II-only paper requires no Part I answer key or attempt.
3. **Student marks** opens by default in Manage paper. Select an assigned group to see every current student, including students with no online attempt, PDF, or marks. Enter Part I and Part II scores and save each row, or press Enter. A shared student appears once, and the roster has no 200-student cutoff. Blank means pending; zero is a recorded mark. Only teachers owning the paper can edit scores.
4. **Part I** appears when its delivery is online. Import MCQ images from a ZIP, or use the expanded question forms to change images, insert questions before any position, add at the end, move questions up/down, and remove questions. Use **Save questions** to apply edits or **Discard changes** to undo unsaved edits. Images support PNG, JPEG, WebP, or GIF up to 5 MB each.
5. ZIP filenames such as `1-3.png` (question 1, answer 3) or `Q2_b.jpg` (question 2, answer 2) supply the initial answer key. Preview and correct detected answers before importing. A ZIP can fill an empty answer sheet or append to a current paper, including one with existing attempts. Authored questions are retained. Imports support up to 200 questions and 25 MB total after extraction. Part I uses question images and has no PDF upload or PDF viewer.
6. Existing Part I attempts retain their original question text, images, order, and point totals when the paper is edited. Correcting an answer key recalculates affected submitted/graded attempts and answer correctness. Manual marks remain authoritative. Raw attempt scores retain their original denominators; class results convert them to the paper's fixed Part I marking scale when question counts differ.
7. **Part II** appears when that part is online. Upload, preview, or replace its question PDF (up to 25 MB). **Part II Attempts** separately lists students' answer PDFs. Replacing a question PDF retains earlier files and student submissions; each submission records the question PDF used. Teachers enter Part II marks in **Student marks**. No Part II answer key is required.
8. Review original online attempts and answers on **Part I Attempts**. A shared student has one attempt even across several assigned groups. Removed questions are archived so their answers and historical reviews remain intact. Papers with results cannot be deleted; unpublish them to retain their data. Private question images and PDFs follow teacher ownership and student membership/attempt access.

Paper setup uses matching Part I and Part II cards. Each has the same **Physical / Online** selector, read-only maximum, and availability fields. Per-student scores are entered in the separate **Student marks** roster. Part I delivery can also change when editing. Previous online attempts remain accessible and keep their results, while new students follow the current delivery method. Converting physical Part I to online creates an answer sheet if needed and leaves the paper in draft until its key is ready. Migration `016_preserve_part1_delivery_history.sql` keeps historical attempt scores in `paper_scores` across delivery changes.

## Student workflow

**Dashboard** shows upcoming online and physical parts, available papers, resumable Part I attempts, Part II PDF submissions, recent results, score trends, and personal statistics. A shared paper appears once in results; its two parts can have separate upcoming events. Dashboard scores use recorded marks only. PDF uploads are submissions, not grades. Schedules use Sri Lanka time, and the dashboard refreshes every minute while visible.

**My classes** lists only the student's memberships at `/student/classes`. Open a class and use its five sections. **Exams** displays online and physical papers together, with clear delivery labels. Physical exams never show an online start button. Online attempts are timed, resumable, saved as the student works, and graded by the server. Correct answers are withheld until submission. The same online paper assigned to several groups still has one attempt per student. Teachers continue to manage class memberships through Groups.

Every chart, class average, maximum, and ranking uses only the selected group's members. Membership in another group never grants access to this workspace. A student is counted once within a group. Online and physical results appear together. Parts release independently: when only Part I has marks, Overall uses Part I and its maximum; it does not invent zeroes for missing Part II. Once both parts are released, incomplete student totals remain pending. Top Performers shows up to five students, with shared ranks and deterministic ordering for ties.

## Data model and migration

- `users` remains the single authentication/profile table. Password hashes are excluded from API responses.
- `papers` is the canonical catalogue for online and physical delivery. `paper_groups` assigns a paper to multiple teacher-owned groups.
- Migration `018_editable_paper_questions.sql` archives removed questions, adds `papers.questions_revision` to prevent stale saves, and snapshots question content/order/points on each attempt without storing answer keys in the snapshot. Key corrections use retained question rows to regrade the relevant attempts. `stored_files.paper_id` permits private teacher previews of staged images; students can only access images assigned to their own attempt. Part II submissions retain `question_pdf_url` for earlier PDF versions.
- Migration `017_optional_paper_parts.sql` allows either part to be absent (`part1_max=0` or `part2_max=0`) while requiring at least one included part. Teacher mark entry, student cards, schedules, progress, and rankings use included parts only. Recorded marks and Part I attempts prevent removing their part; question banks are retained when an unattempted Part I is excluded. Part II-only papers support physical marks or direct online PDF uploads, with no Part I fields to complete. Dashboard completed-paper counts require every included part to be submitted or marked.
- Original `questions`, `exam_attempts`, `student_answers`, and `paper_marks` rows retain their IDs and content. Their foreign keys now target the canonical catalogue. `paper_scores` combines submitted online scores and teacher-entered results without duplicating them.
- `student_groups` and `student_group_members` retain their existing identities. Group membership is authoritative; the legacy `is_student` column is only for old integrations.
- Migrations `013_unified_group_papers.sql` and `014_restore_paper_group_catalogue.sql` replace the split catalogue and restore the named papers. Existing access is retained by copying memberships to destination groups. Legacy `exams`, `progress_papers`, and `exam_groups` names are read projections of the canonical catalogue; they store no duplicate paper data.
- The old exam UI and generic exam CRUD API are retired. Old page URLs redirect to the new workspace; retired API endpoints respond with HTTP 410. Account lookup remains limited to the caller's public profile.

### Restored catalogue

| Group                 | Papers                                 | Delivery                          |
| --------------------- | -------------------------------------- | --------------------------------- |
| 2027 Term Papers      | Chemistry Paper 01; Chemistry Paper 03 | Online                            |
| 2027 Paper Clz Papers | Paper Class Day 02                     | Online                            |
| 2027 Paper Clz Papers | Season 1 Paper 1                       | Physical; original marks retained |
| 2027 Special Papers   | Christmas Special Paper                | Online                            |

The existing Theory group and its memberships are retained. It displays empty states until a paper is assigned; no results are fabricated. Migration `015_independent_paper_parts.sql` keeps the existing delivery/timing fields for Part I, adds independent Part II settings and question PDF, and preserves all historical papers, attempts, marks, and files. `paper_part2_submissions` stores private, versioned answer uploads. Only the submitting student with current access and the owning teacher can retrieve them. Replacements do not discard earlier uploads.

## Validation and recovery

Run `npm run format` to format source, configuration, documentation, and PostgreSQL migrations. Use `npm run format:check` to verify formatting without changing files. Shared settings live in `.prettierrc.json` and `.editorconfig`; dependencies, generated files, uploads, backups, and package-manager lockfiles are excluded.

`npm test` checks migrations, group isolation, result calculations, physical mark entry, server-side online grading, timing, attempts, private file access, and account merging against disposable PostgreSQL via PGlite. `npm run test:papers`, `npm run test:progress`, and `npm run test:groups` run the rebuilt paper integration suite. Use `npm run typecheck`, `npm run lint`, and `npm run build` for application checks.

Before the rebuild, a full database archive and the complete original source implementation were saved under the Git-ignored `database-backups/before-paper-rebuild-20261229T075808Z/` folder. `database.dump` is the PostgreSQL backup; `implementation-before.zip` is the original code. `LOCAL_REBUILD_VERIFIED.json` records the full-restore rehearsal and preserved data counts. [Chem-Dula-Database-Schema.drawio](Chem-Dula-Database-Schema.drawio) documents the database.

Apply database migrations before deploying the new application. An older deployed app still contains the retired interface; redeploy this code to replace it in production.
