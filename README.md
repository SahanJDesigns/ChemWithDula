# Chem Dula - group paper workspaces

Students work inside their assigned groups. Every group provides **Overall**, **Part I**, **Part II**, **Top Performers**, and **Exams**. Results from online and physical papers use the same charts and group-scoped comparisons.

## Run locally

Configure `DATABASE_URL` or `DATABASE_URL_UNPOOLED` in `.env.local`, install dependencies, run `npm run db:migrate`, then `npm run dev`. Development uses `.next-dev`; production builds and `npm start` use `.next`, so building cannot replace the running dev server's chunks.

## Teacher workflow

1. Create groups in **Groups** and assign students on **Students**. A student can belong to several groups.
2. Open **Papers & exams** and use **Include Part I** and **Include Part II** to choose either part or both. At least one part is required. Configure each included part independently as **online** or **physical**, with its own opening and closing time. Assign one or more groups and a date. Maximum marks are read-only in setup. Existing maximums are preserved; online Part I follows its question total. A Part II-only paper requires no Part I answer key or attempt.
3. **Student marks** opens by default in Manage paper. Select an assigned group to see every current student, including students with no online attempt, PDF, or marks. Enter Part I and Part II scores and save each row, or press Enter. A shared student appears once, and the roster has no 200-student cutoff. Blank means pending; zero is a recorded mark. Only teachers owning the paper can edit scores.
4. Use **Import MCQ ZIP** in Manage paper for Part I question images. Name images like `1-3.png` (question 1, answer 3) or `Q2_b.jpg` (question 2, answer 2). Preview images and correct detected answers before importing. The ZIP can define a new, empty answer sheet or append to an unattempted question set. Existing authored questions are kept. Online maximums follow question totals; physical maximums and teacher-entered marks stay the same. Imports support up to 200 questions, 5 MB per image, and 25 MB in total after extraction. Part I uses images and has no PDF upload or PDF viewer.
5. **Part I answer key** supports online grading and optional physical-paper reference keys. A manual Part I mark overrides its automatic score; clearing it restores the automatic score. Saving Part II alone leaves Part I untouched. Part II has its own question PDF upload. Online Part II accepts private answer PDFs during its own window; review the latest PDF and earlier versions under **Part II PDFs**, then enter the teacher's Part II score in **Student marks**. No Part II answer key is required.
6. Review original online attempts and answers on the **Attempts** tab. Changing an answer key recalculates submitted online scores. A ZIP cannot change a question set after Part I has attempts, or online Part I has teacher-entered marks. Images and questions import atomically and remain private to authorized teachers and students. Papers with results cannot be deleted; unpublish them to retain their data. Historical files remain stored.

Paper setup uses matching Part I and Part II cards. Each has the same **Physical / Online** selector, read-only maximum, and availability fields. Per-student scores are entered in the separate **Student marks** roster. Part I delivery can also change when editing. Previous online attempts remain accessible and keep their results, while new students follow the current delivery method. Converting physical Part I to online creates an answer sheet if needed and leaves the paper in draft until its key is ready. Migration `016_preserve_part1_delivery_history.sql` keeps historical attempt scores in `paper_scores` across delivery changes.

## Student workflow

**Dashboard** shows upcoming online and physical parts, available papers, resumable Part I attempts, Part II PDF submissions, recent results, score trends, and personal statistics. A shared paper appears once in results; its two parts can have separate upcoming events. Dashboard scores use recorded marks only. PDF uploads are submissions, not grades. Schedules use Sri Lanka time, and the dashboard refreshes every minute while visible.

**My classes** lists only the student's memberships at `/student/classes`. Open a class and use its five sections. **Exams** displays online and physical papers together, with clear delivery labels. Physical exams never show an online start button. Online attempts are timed, resumable, saved as the student works, and graded by the server. Correct answers are withheld until submission. The same online paper assigned to several groups still has one attempt per student. Teachers continue to manage class memberships through Groups.

Every chart, class average, maximum, and ranking uses only the selected group's members. Membership in another group never grants access to this workspace. A student is counted once within a group. Online and physical results appear together. Parts release independently: when only Part I has marks, Overall uses Part I and its maximum; it does not invent zeroes for missing Part II. Once both parts are released, incomplete student totals remain pending. Top Performers shows up to five students, with shared ranks and deterministic ordering for ties.

## Data model and migration

- `users` remains the single authentication/profile table. Password hashes are excluded from API responses.
- `papers` is the canonical catalogue for online and physical delivery. `paper_groups` assigns a paper to multiple teacher-owned groups.
- Migration `017_optional_paper_parts.sql` allows either part to be absent (`part1_max=0` or `part2_max=0`) while requiring at least one included part. Teacher mark entry, student cards, schedules, progress, and rankings use included parts only. Recorded marks and Part I attempts prevent removing their part; question banks are retained when an unattempted Part I is excluded. Part II-only papers support physical marks or direct online PDF uploads, with no Part I fields to complete. Dashboard completed-paper counts require every included part to be submitted or marked.
- Original `questions`, `exam_attempts`, `student_answers`, and `paper_marks` rows retain their IDs and content. Their foreign keys now target the canonical catalogue. `paper_scores` combines submitted online scores and teacher-entered results without duplicating them.
- `student_groups` and `student_group_members` retain their existing identities. Group membership is authoritative; the legacy `is_student` column is only for old integrations.
- Migrations `013_unified_group_papers.sql` and `014_restore_paper_group_catalogue.sql` replace the split catalogue and restore the named papers. Existing access is retained by copying memberships to destination groups. Legacy `exams`, `progress_papers`, and `exam_groups` names are read projections of the canonical catalogue; they store no duplicate paper data.
- The old exam UI and generic exam CRUD API are retired. Old page URLs redirect to the new workspace; retired API endpoints respond with HTTP 410. Account lookup remains limited to the caller's public profile.

### Restored catalogue

| Group | Papers | Delivery |
| --- | --- | --- |
| 2027 Term Papers | Chemistry Paper 01; Chemistry Paper 03 | Online |
| 2027 Paper Clz Papers | Paper Class Day 02 | Online |
| 2027 Paper Clz Papers | Season 1 Paper 1 | Physical; original marks retained |
| 2027 Special Papers | Christmas Special Paper | Online |

The existing Theory group and its memberships are retained. It displays empty states until a paper is assigned; no results are fabricated. Migration `015_independent_paper_parts.sql` keeps the existing delivery/timing fields for Part I, adds independent Part II settings and question PDF, and preserves all historical papers, attempts, marks, and files. `paper_part2_submissions` stores private, versioned answer uploads. Only the submitting student with current access and the owning teacher can retrieve them. Replacements do not discard earlier uploads.

## Validation and recovery

`npm test` checks migrations, group isolation, result calculations, physical mark entry, server-side online grading, timing, attempts, private file access, and account merging against disposable PostgreSQL via PGlite. `npm run test:papers`, `npm run test:progress`, and `npm run test:groups` run the rebuilt paper integration suite. Use `npm run typecheck`, `npm run lint`, and `npm run build` for application checks.

Before the rebuild, a full database archive and the complete original source implementation were saved under the Git-ignored `database-backups/before-paper-rebuild-20261229T075808Z/` folder. `database.dump` is the PostgreSQL backup; `implementation-before.zip` is the original code. `LOCAL_REBUILD_VERIFIED.json` records the full-restore rehearsal and preserved data counts. [Chem-Dula-Database-Schema.drawio](Chem-Dula-Database-Schema.drawio) documents the database.

Apply database migrations before deploying the new application. An older deployed app still contains the retired interface; redeploy this code to replace it in production.
