import { sql } from '@/lib/db';
import { accessiblePaper, PaperError, studentPaperView } from '@/lib/papers-server';
import { isUuid } from '@/lib/progress';
import { ExamAttempt } from '@/lib/types';
import { partAvailability } from '@/lib/paper-parts';

export function attemptDeadline(
  paper: { duration_minutes: number; end_time: string | null },
  attempt: { started_at: string }
) {
  return Math.min(
    Date.parse(attempt.started_at) + paper.duration_minutes * 60000,
    paper.end_time ? Date.parse(paper.end_time) : Infinity
  );
}
export async function submitPaperAttempt(paperId: string, studentId: string) {
  // Serialize saving/submitting through the attempt row. Repeated submissions
  // are idempotent; the server calculates every correctness flag and total.
  const [, , result] = await sql.transaction([
    sql`SELECT id FROM exam_attempts WHERE exam_id=${paperId} AND student_id=${studentId} FOR UPDATE`,
    sql`UPDATE student_answers a SET is_correct=(a.selected_option IS NOT NULL AND a.selected_option=key.correct_option)
      FROM exam_attempts attempt CROSS JOIN LATERAL jsonb_to_recordset(attempt.question_snapshot) AS q(id uuid)
      JOIN questions key ON key.id=q.id
      WHERE a.question_id=q.id AND a.attempt_id=attempt.id
        AND attempt.exam_id=${paperId} AND attempt.student_id=${studentId} AND attempt.submitted_at IS NULL`,
    sql`UPDATE exam_attempts attempt SET submitted_at=now(),is_graded=true,
      score=(SELECT coalesce(sum(CASE WHEN a.selected_option=key.correct_option THEN q.points ELSE 0 END),0)::int
        FROM jsonb_to_recordset(attempt.question_snapshot) AS q(id uuid,points int)
        JOIN questions key ON key.id=q.id
        LEFT JOIN student_answers a ON a.question_id=q.id AND a.attempt_id=attempt.id),
      total_points=(SELECT coalesce(sum(q.points),0)::int FROM jsonb_to_recordset(attempt.question_snapshot) AS q(points int))
      WHERE attempt.exam_id=${paperId} AND attempt.student_id=${studentId} AND attempt.submitted_at IS NULL RETURNING *`,
  ]);
  if (result.length) return result[0] as ExamAttempt;
  const [existing] =
    await sql`SELECT * FROM exam_attempts WHERE exam_id=${paperId} AND student_id=${studentId}`;
  if (!existing) throw new PaperError('Start this exam before submitting.', 409);
  return existing as ExamAttempt;
}
export async function onlinePaperSession(
  groupId: string,
  paperId: string,
  user: { id: string; role: string },
  start = false
) {
  const paper = await accessiblePaper(groupId, paperId, user);
  if (user.role !== 'student')
    throw new PaperError('Online attempts are for student accounts.', 403);
  if (paper.part1_max === 0) throw new PaperError('This paper does not include Part I.');
  let [attempt] =
    (await sql`SELECT * FROM exam_attempts WHERE exam_id=${paperId} AND student_id=${user.id}`) as unknown as ExamAttempt[];
  if (paper.delivery_mode !== 'online' && !attempt)
    throw new PaperError('This Part I is taken physically.', 400);
  const now = Date.now();
  if (start && !attempt) {
    const availability = partAvailability(paper, 1, now);
    if (availability === 'scheduled') throw new PaperError('Part I has not opened yet.', 409);
    if (availability === 'closed') throw new PaperError('Part I is closed.', 409);
    const [key] =
      await sql`SELECT count(*)::int AS total,count(correct_option)::int AS keyed FROM questions WHERE exam_id=${paperId} AND NOT is_archived`;
    if (!key.total || key.total !== key.keyed)
      throw new PaperError('The teacher has not completed the answer key.', 409);
    // Coordinate starts with ZIP imports and recheck the current question key.
    await sql.transaction([
      sql`SELECT id FROM papers WHERE id=${paperId} FOR UPDATE`,
      sql`INSERT INTO exam_attempts (exam_id,student_id)
        SELECT p.id,${user.id}::uuid FROM papers p WHERE p.id=${paperId} AND p.is_published AND p.part1_max>0 AND p.delivery_mode='online'
          AND public.student_can_access_paper(p.id,${user.id}::uuid)
          AND now()>=coalesce(p.start_time,'-infinity'::timestamptz) AND now()<coalesce(p.end_time,'infinity'::timestamptz)
          AND EXISTS(SELECT 1 FROM questions WHERE exam_id=p.id AND NOT is_archived)
          AND NOT EXISTS(SELECT 1 FROM questions WHERE exam_id=p.id AND NOT is_archived AND correct_option IS NULL)
        ON CONFLICT (exam_id,student_id) DO NOTHING`,
    ]);
    [attempt] =
      (await sql`SELECT * FROM exam_attempts WHERE exam_id=${paperId} AND student_id=${user.id}`) as unknown as ExamAttempt[];
    if (!attempt)
      throw new PaperError(
        'The paper or its availability changed. Reload before starting Part I.',
        409
      );
  }
  if (attempt && !attempt.submitted_at && attemptDeadline(paper, attempt) <= now)
    attempt = await submitPaperAttempt(paperId, user.id);
  const review = !!attempt?.submitted_at;
  // No answer key or correctness flags reach the student before submission.
  const questions = attempt
    ? await sql(
        `SELECT id,question_text,image_url,option_a,option_b,option_c,option_d,option_e,
    option_a_image_url,option_b_image_url,option_c_image_url,option_d_image_url,option_e_image_url,order_index,points${review ? ',(SELECT key.correct_option FROM questions key WHERE key.id=q.id) AS correct_option' : ''}
    FROM jsonb_to_recordset($1::jsonb) AS q(id uuid,question_text text,image_url text,option_a text,option_b text,option_c text,option_d text,option_e text,
      option_a_image_url text,option_b_image_url text,option_c_image_url text,option_d_image_url text,option_e_image_url text,order_index int,points int,correct_option text)
    ORDER BY order_index,id`,
        [JSON.stringify(attempt.question_snapshot)]
      )
    : [];
  const answers = attempt
    ? await sql(
        `SELECT question_id,selected_option${review ? ',is_correct' : ''}
    FROM student_answers WHERE attempt_id=$1`,
        [attempt.id]
      )
    : [];
  // Return only the curated question projection, never the stored snapshot.
  const { question_snapshot: privateSnapshot, ...safeAttempt } = attempt || {};
  return {
    paper: { ...studentPaperView(paper), pdf_url: attempt ? paper.pdf_url : null },
    attempt: attempt ? safeAttempt : null,
    questions,
    answers,
    deadline: attempt ? new Date(attemptDeadline(paper, attempt)).toISOString() : null,
  };
}
export async function savePaperAnswers(
  groupId: string,
  paperId: string,
  user: { id: string; role: string },
  values: unknown
) {
  const paper = await accessiblePaper(groupId, paperId, user);
  if (user.role !== 'student') throw new PaperError('Only students can answer online papers.', 403);
  if (paper.part1_max === 0) throw new PaperError('This paper does not include Part I.');
  if (!Array.isArray(values) || !values.length || values.length > 200)
    throw new PaperError('Send 1–200 answers.');
  const answers = new Map<string, string | null>();
  for (const value of values) {
    if (
      !value ||
      !isUuid(value.question_id) ||
      (value.selected_option !== null && !['a', 'b', 'c', 'd', 'e'].includes(value.selected_option))
    )
      throw new PaperError('Invalid answer.');
    answers.set(value.question_id, value.selected_option);
  }
  const [attempt] =
    (await sql`SELECT * FROM exam_attempts WHERE exam_id=${paperId} AND student_id=${user.id}`) as unknown as ExamAttempt[];
  if (!attempt) throw new PaperError('Start the exam first.', 409);
  if (attempt.submitted_at) throw new PaperError('This exam has already been submitted.', 409);
  if (attemptDeadline(paper, attempt) <= Date.now()) {
    await submitPaperAttempt(paperId, user.id);
    throw new PaperError('Your exam time has ended and the saved answers were submitted.', 409);
  }
  const ids = [...answers.keys()],
    options = [...answers.values()];
  const [valid] =
    await sql`SELECT count(*)::int AS count FROM jsonb_to_recordset(${JSON.stringify(attempt.question_snapshot)}::jsonb) AS q(id uuid) WHERE q.id=ANY(${ids}::uuid[])`;
  if (valid.count !== ids.length) throw new PaperError('An answer does not belong to this paper.');
  const [, saved] = await sql.transaction([
    sql`SELECT id FROM exam_attempts WHERE id=${attempt.id} FOR UPDATE`,
    sql`INSERT INTO student_answers (attempt_id,question_id,selected_option)
      SELECT a.id,requested.question_id,requested.selected_option FROM exam_attempts a
      CROSS JOIN unnest(${ids}::uuid[],${options}::text[]) requested(question_id,selected_option)
      JOIN papers p ON p.id=a.exam_id
      WHERE a.id=${attempt.id} AND a.submitted_at IS NULL
        AND now()<least(a.started_at+make_interval(mins=>p.duration_minutes),coalesce(p.end_time,'infinity'::timestamptz))
      ON CONFLICT (attempt_id,question_id) DO UPDATE SET selected_option=EXCLUDED.selected_option,is_correct=NULL RETURNING question_id`,
  ]);
  if (saved.length !== ids.length)
    throw new PaperError('The exam has already been submitted or its time has ended.', 409);
  return { saved: saved.length };
}
