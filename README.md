# dula

[![Open in Bolt](https://bolt.new/static/open-in-bolt.svg)](https://bolt.new/~/sb1-flrvsq5h)

## Student profiles and progress

Run `npm install` and `npm run db:migrate` with `DATABASE_URL` (or `DATABASE_URL_UNPOOLED`) configured in `.env.local`, then run `npm run dev`.

- Students can update their name, email, phone, and school in **Profile**, and upload, replace, or remove a profile photo (JPEG, PNG, WebP, or GIF, up to 2 MB). Photos are stored in Neon and saved immediately without resetting unsaved personal details.
- Teachers can search by name, school, email, or phone in **Students**, manage the `is_student` label, and open each student's progress.
- **Marks** lets teachers create dated papers with separate maximum marks for Part I and Part II, then save or update marks per student. Blank parts remain pending; zero is a recorded mark. Clearing both parts removes that student's result for the paper.
- Students labelled `is_student` see **Progress** with Overall, Part I, Part II, and **Top Performers** tabs. Overall treats each paper part as a separate result, normalized to a percentage, and compares it with that part's class maximum and average. Average and best marks use the student's recorded results. Teachers see progress for papers they own.
- A part is released when at least one labelled student has a mark for it, including zero. Unmarked parts and papers are excluded. Latest results follow paper creation order, regardless of the paper date; Part II follows Part I when both are released. A student's missing mark stays pending even when classmates have marks for that part.
- **Top Performers** defaults to the latest released paper part and allows selecting earlier released parts. It shows the top 10 ranking positions with profile photo, name, school, and marks. Equal marks share a rank, including ties at the last position. Students without a mark for the selected part and accounts without `is_student` are excluded.
- These paper marks are teacher-entered results, separate from the existing automatically graded MCQ attempts.

Migration `009_student_profiles_and_progress.sql` supports both fresh databases and existing progress tables. It retains existing marks and labels; when introducing `is_student` for the first time, existing student accounts are labelled automatically. Disabling a label retains stored marks.

Migration `010_student_profile_photos.sql` adds the optional profile photo URL. Apply it with `npm run db:migrate` before using photo uploads or the updated progress views.

Validation: `npm run test:progress` exercises the API handlers and migrations against disposable PostgreSQL via PGlite, without changing the configured database. Use `npm run typecheck`, `npm run lint`, and `npm run build` for the application checks.
