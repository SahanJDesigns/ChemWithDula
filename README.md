# Chem Dula - group paper workspaces

Students work inside their assigned groups. Every group provides **Overall**, **Part I**, **Part II**, **Top Performers**, and **Exams**. Results from online and physical papers use the same charts and group-scoped comparisons.

## Run locally

Configure `DATABASE_URL` or `DATABASE_URL_UNPOOLED` in `.env.local`, install dependencies, run `npm run db:migrate`, then `npm run dev`. Development uses `.next-dev`; production builds and `npm start` use `.next`, so building cannot replace the running dev server's chunks.

## Teacher workflow

1. Create groups in **Groups** and assign students on **Students**. A student can belong to several groups.
2. Open **Papers & exams** and create an **online** or **physical** paper. Assign one or more groups, a date, and maximum marks. A Part II maximum of zero means Part I only.
3. For online papers, set the questions/answer key, optionally upload a PDF, configure duration and availability, and publish when the key is complete. Existing question/option images are retained. Part I is graded on the server; optional Part II marks are entered by the teacher.
4. For physical papers, enter Part I and Part II on the paper's **Marks** tab. Blank is pending; zero is a recorded mark. Save each student row. Publishing makes the paper and released results visible to its groups.
5. Review original online attempts and answers on the **Attempts** tab. Changing an answer key recalculates submitted online scores. Papers with results cannot be deleted; unpublish them to retain their data.

## Student workflow

**Dashboard** shows upcoming online and physical exams, available papers, resumable attempts, recent results, score trends, and personal statistics. A paper shared by several classes is counted once. Dashboard scores use recorded parts only, and pending marks stay pending. Schedules use Sri Lanka time, and the dashboard refreshes every minute while visible.

**My classes** lists only the student's memberships at `/student/classes`. Open a class and use its five sections. **Exams** displays online and physical papers together, with clear delivery labels. Physical exams never show an online start button. Online attempts are timed, resumable, saved as the student works, and graded by the server. Correct answers are withheld until submission. The same online paper assigned to several groups still has one attempt per student. Teachers continue to manage class memberships through Groups.

Every chart, class average, maximum, and ranking uses only the selected group's members. Membership in another group never grants access to this workspace. A student is counted once within a group. Online and physical results appear together. Parts release independently: when only Part I has marks, Overall uses Part I and its maximum; it does not invent zeroes for missing Part II. Once both parts are released, incomplete student totals remain pending. Top Performers shows up to five students, with shared ranks and deterministic ordering for ties.

## Data model and migration

- `users` remains the single authentication/profile table. Password hashes are excluded from API responses.
- `papers` is the canonical catalogue for online and physical delivery. `paper_groups` assigns a paper to multiple teacher-owned groups.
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

The existing Theory group and its memberships are retained. It displays empty states until a paper is assigned; no results are fabricated.

## Validation and recovery

`npm test` checks migrations, group isolation, result calculations, physical mark entry, server-side online grading, timing, attempts, private file access, and account merging against disposable PostgreSQL via PGlite. `npm run test:papers`, `npm run test:progress`, and `npm run test:groups` run the rebuilt paper integration suite. Use `npm run typecheck`, `npm run lint`, and `npm run build` for application checks.

Before the rebuild, a full database archive and the complete original source implementation were saved under the Git-ignored `database-backups/before-paper-rebuild-20261229T075808Z/` folder. `database.dump` is the PostgreSQL backup; `implementation-before.zip` is the original code. `LOCAL_REBUILD_VERIFIED.json` records the full-restore rehearsal and preserved data counts. [Chem-Dula-Database-Schema.drawio](Chem-Dula-Database-Schema.drawio) documents the database.

Apply database migrations before deploying the new application. An older deployed app still contains the retired interface; redeploy this code to replace it in production.
