import { sql } from '@/lib/db';
import { isUuid } from '@/lib/progress';
import { mcqAnswer } from '@/lib/mcq-zip';
import { ownedPaper, PaperError } from '@/lib/papers-server';
import type { Paper, PaperQuestion } from '@/lib/types';

const letters = ['a', 'b', 'c', 'd', 'e'] as const;
const imageFields = ['image_url', ...letters.map((letter) => `option_${letter}_image_url`)];

export async function savePaperQuestions(
  paper: Paper,
  teacherId: string,
  body: Record<string, unknown>
) {
  const replace = body?.replace_all === true,
    incoming = body?.questions;
  if (paper.part1_max === 0) throw new PaperError('This paper does not include Part I.');
  if (replace && paper.delivery_mode !== 'online')
    throw new PaperError('Question editing is available for online Part I.');
  if (!Array.isArray(incoming) || incoming.length > 200 || (!replace && !incoming.length))
    throw new PaperError('Send up to 200 questions.');
  if (
    incoming.some((q) => !q || !isUuid(q.id)) ||
    new Set(incoming.map((q) => q.id)).size !== incoming.length
  )
    throw new PaperError('Each question needs a unique, valid ID.');
  const current =
    (await sql`SELECT * FROM questions WHERE exam_id=${paper.id} AND NOT is_archived ORDER BY order_index,id`) as PaperQuestion[];
  const byId = new Map(current.map((q) => [q.id, q]));
  if (!replace && incoming.some((q) => !byId.has(q.id)))
    throw new PaperError('Question list is invalid.');
  const ids = incoming.map((q) => q.id);
  const foreign = ids.length
    ? await sql`SELECT id FROM questions WHERE id=ANY(${ids}::uuid[])
    AND (exam_id<>${paper.id} OR is_archived)`
    : [];
  if (foreign.length)
    throw new PaperError(
      'A question belongs to another paper or was removed. Reload the paper.',
      409
    );
  const patches = new Map(incoming.map((q) => [q.id, q]));
  const source = replace
    ? incoming
    : current.map((q) => (patches.has(q.id) ? { ...q, ...patches.get(q.id) } : q));
  const changedImageUrls = new Set<string>();
  const rows = source.map((input, index) => {
    const old = byId.get(input.id);
    const row: Record<string, unknown> = {
      id: input.id,
      question_text: input.question_text ?? old?.question_text ?? `Question ${index + 1}`,
      points: old?.points ?? 1,
      order_index: index,
      is_new: !old,
      correct_option:
        input.correct_option === undefined ? (old?.correct_option ?? null) : input.correct_option,
    };
    if (typeof row.question_text !== 'string' || row.question_text.length > 10000)
      throw new PaperError('Question text must be at most 10,000 characters.');
    if (row.correct_option !== null && !mcqAnswer(row.correct_option))
      throw new PaperError('Choose a correct answer from 1 to 5.');
    if (row.correct_option !== null) row.correct_option = mcqAnswer(row.correct_option);
    for (const letter of letters) {
      const field = `option_${letter}`;
      row[field] =
        input[field] ?? old?.[field as keyof PaperQuestion] ?? `(${letters.indexOf(letter) + 1})`;
      if (typeof row[field] !== 'string' || (row[field] as string).length > 2000)
        throw new PaperError('Answer options must be at most 2,000 characters.');
    }
    for (const field of imageFields) {
      const previous = old?.[field as keyof PaperQuestion] ?? null;
      const value = input[field] === undefined ? previous : input[field] || null;
      if (value !== null && (typeof value !== 'string' || value.length > 2048))
        throw new PaperError('Choose a valid question image.');
      if (value && value !== previous) changedImageUrls.add(value as string);
      row[field] = value;
    }
    return row;
  });
  for (const url of changedImageUrls) {
    const match = url.match(/^\/api\/files\/([0-9a-f-]{36})\/[^?#]+$/i);
    if (!match || !isUuid(match[1]))
      throw new PaperError("Upload question images using this paper's image controls.");
    const [file] =
      await sql`SELECT f.id FROM stored_files f WHERE f.id=${match[1]} AND (f.paper_id=${paper.id} OR EXISTS (
      SELECT 1 FROM questions q WHERE q.exam_id=${paper.id} AND (q.image_url=${url} OR q.option_a_image_url=${url}
        OR q.option_b_image_url=${url} OR q.option_c_image_url=${url} OR q.option_d_image_url=${url} OR q.option_e_image_url=${url})))`;
    if (!file) throw new PaperError('This image was not uploaded for this paper.', 403);
  }
  const revision = body.expected_revision ?? paper.questions_revision;
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0)
    throw new PaperError('Reload the paper before saving questions.', 409);
  const points = rows.reduce((sum, row) => sum + Number(row.points), 0);
  if (points > 10000) throw new PaperError('Question totals must not exceed 10,000 points.');
  const missingKey = rows.some((q) => q.correct_option === null);
  if (paper.is_published && rows.length && missingKey)
    throw new PaperError(
      'Choose every correct answer before saving a published paper, or unpublish it first.'
    );
  const [, result] = await sql.transaction([
    sql`SELECT id FROM papers WHERE id=${paper.id} AND teacher_id=${teacherId} FOR UPDATE`,
    sql`WITH allowed AS (
      SELECT p.id,p.delivery_mode,p.part1_max,
        (EXISTS(SELECT 1 FROM exam_attempts WHERE exam_id=p.id) OR EXISTS(SELECT 1 FROM paper_marks WHERE paper_id=p.id AND part1_score IS NOT NULL)) AS fixed_maximum
      FROM papers p WHERE p.id=${paper.id} AND p.teacher_id=${teacherId} AND p.questions_revision=${revision} AND p.part1_max>0
        AND (${!replace} OR p.delivery_mode='online') AND (NOT p.is_published OR ${!missingKey} OR ${rows.length === 0})
    ), requested AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(id uuid,question_text text,image_url text,
        option_a text,option_b text,option_c text,option_d text,option_e text,correct_option text,order_index int,points int,is_new boolean,
        option_a_image_url text,option_b_image_url text,option_c_image_url text,option_d_image_url text,option_e_image_url text)
    ), archived AS (
      UPDATE questions q SET is_archived=true FROM allowed a WHERE q.exam_id=a.id AND NOT q.is_archived
        AND NOT EXISTS(SELECT 1 FROM requested r WHERE r.id=q.id) RETURNING q.id
    ), inserted AS (
      INSERT INTO questions (id,exam_id,question_text,image_url,option_a,option_b,option_c,option_d,option_e,correct_option,order_index,points,
        option_a_image_url,option_b_image_url,option_c_image_url,option_d_image_url,option_e_image_url)
      SELECT r.id,a.id,r.question_text,r.image_url,r.option_a,r.option_b,r.option_c,r.option_d,r.option_e,r.correct_option,r.order_index,r.points,
        r.option_a_image_url,r.option_b_image_url,r.option_c_image_url,r.option_d_image_url,r.option_e_image_url
      FROM requested r CROSS JOIN allowed a WHERE r.is_new RETURNING id
    ), changed AS (
      UPDATE questions q SET question_text=r.question_text,image_url=r.image_url,option_a=r.option_a,option_b=r.option_b,option_c=r.option_c,
        option_d=r.option_d,option_e=r.option_e,correct_option=r.correct_option,order_index=r.order_index,
        option_a_image_url=r.option_a_image_url,option_b_image_url=r.option_b_image_url,option_c_image_url=r.option_c_image_url,
        option_d_image_url=r.option_d_image_url,option_e_image_url=r.option_e_image_url
      FROM requested r CROSS JOIN allowed a WHERE q.id=r.id AND q.exam_id=a.id AND NOT r.is_new AND NOT q.is_archived RETURNING q.id
    ), updated AS (
      UPDATE papers p SET questions_revision=p.questions_revision+1,
        part1_max=CASE WHEN a.delivery_mode='online' AND NOT a.fixed_maximum AND ${points}>0 THEN ${points} ELSE a.part1_max END,
        is_published=CASE WHEN a.delivery_mode='online' AND ${rows.length === 0} THEN false ELSE p.is_published END,updated_at=now()
      FROM allowed a WHERE p.id=a.id RETURNING p.id
    ) SELECT (SELECT count(*)::int FROM updated) AS updated,(SELECT count(*)::int FROM changed)+(SELECT count(*)::int FROM inserted) AS saved`,
  ]);
  if (result[0]?.updated !== 1)
    throw new PaperError(
      'This paper changed in another window. Reload it before saving your edits.',
      409
    );
  return {
    saved: incoming.length,
    paper: await ownedPaper(paper.id, teacherId),
    questions:
      await sql`SELECT * FROM questions WHERE exam_id=${paper.id} AND NOT is_archived ORDER BY order_index,id`,
  };
}
