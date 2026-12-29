import { randomUUID } from 'node:crypto';
import { sql } from '@/lib/db';
import { ownedPaper, paperResponse, paperUser, PaperError } from '@/lib/papers-server';
import { MCQ_ZIP_LIMIT, McqZipError, mcqAnswer, readMcqZip } from '@/lib/mcq-zip';

export const runtime = 'nodejs';

export async function POST(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id);
    if (paper.part1_max === 0)
      throw new PaperError('Include Part I before importing MCQ questions.');
    const form = await req.formData(),
      file = form.get('file'),
      mode = form.get('mode') || 'replace_empty';
    if (mode !== 'replace_empty' && mode !== 'append')
      throw new PaperError('Choose an import method.');
    if (
      !file ||
      typeof file === 'string' ||
      !file.name.toLowerCase().endsWith('.zip') ||
      !file.size ||
      file.size > MCQ_ZIP_LIMIT
    )
      throw new PaperError('Choose a ZIP file up to 25 MB.');
    let parsed: Awaited<ReturnType<typeof readMcqZip>>;
    try {
      parsed = await readMcqZip(await file.arrayBuffer());
    } catch (error) {
      throw new PaperError(
        error instanceof McqZipError ? error.message : 'Unable to read this ZIP archive.'
      );
    }
    let overrides: Record<string, unknown> = {};
    const raw = form.get('custom_answers');
    if (raw !== null) {
      try {
        if (typeof raw !== 'string') throw new Error();
        const value = JSON.parse(raw);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        overrides = value;
      } catch {
        throw new PaperError('Answer corrections must be a valid answer map.');
      }
      if (
        Object.entries(overrides).some(
          ([number, answer]) =>
            !parsed.questions.some((question) => String(question.number) === number) ||
            !mcqAnswer(answer)
        )
      )
        throw new PaperError(
          'Provide valid answers from 1 to 5, or a to e, for the imported questions.'
        );
    }
    const images = parsed.questions.map((question, index) => ({
      id: randomUUID(),
      file_name: `question-${index + 1}.${question.filename.split('.').pop()?.toLowerCase()}`,
      mime_type: question.mimeType,
      data: Buffer.from(question.data).toString('base64'),
      file_size: question.data.byteLength,
      question_text: `Question ${question.number}`,
      correct_option: mcqAnswer(overrides[String(question.number)]) || question.answer,
      position: index,
    }));
    const expectedRevision =
      form.get('expected_revision') === null
        ? paper.questions_revision
        : Number(form.get('expected_revision'));
    if (!Number.isInteger(expectedRevision) || expectedRevision < 0)
      throw new PaperError('Reload the paper before importing.', 409);
    // Files and questions commit together. The parent lock coordinates imports
    // with attempts and marks; recheck eligibility after acquiring it.
    const [, result] = await sql.transaction([
      sql`SELECT id FROM papers WHERE id=${paper.id} AND teacher_id=${user.id} FOR UPDATE`,
      sql`WITH allowed AS (
        SELECT p.id,
          CASE WHEN ${mode}='append' THEN coalesce((SELECT max(order_index)+1 FROM questions WHERE exam_id=p.id AND NOT is_archived),0) ELSE 0 END AS first_order,
          CASE WHEN ${mode}='append' THEN coalesce((SELECT sum(points) FROM questions WHERE exam_id=p.id AND NOT is_archived),0) ELSE 0 END AS existing_points
        FROM papers p WHERE p.id=${paper.id} AND p.teacher_id=${user.id} AND p.part1_max>0 AND p.questions_revision=${expectedRevision}
          AND (${mode}='append' OR NOT EXISTS(SELECT 1 FROM questions q WHERE q.exam_id=p.id AND NOT q.is_archived AND NOT (
            q.question_text='Question '||(q.order_index+1) AND q.points=1 AND q.correct_option IS NULL AND coalesce(q.image_url,'')=''
            AND q.option_a='(1)' AND q.option_b='(2)' AND q.option_c='(3)' AND q.option_d='(4)' AND q.option_e='(5)'
            AND coalesce(q.option_a_image_url,'')='' AND coalesce(q.option_b_image_url,'')='' AND coalesce(q.option_c_image_url,'')=''
            AND coalesce(q.option_d_image_url,'')='' AND coalesce(q.option_e_image_url,'')='')))
          AND (${mode}<>'append' OR (SELECT count(*) FROM questions WHERE exam_id=p.id AND NOT is_archived)+${images.length}<=200)
      ), requested AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(images)}::jsonb)
          AS r(id uuid,file_name text,mime_type text,data text,file_size int,question_text text,correct_option text,position int)
      ), removed AS (
        UPDATE questions q SET is_archived=true FROM allowed a WHERE q.exam_id=a.id AND NOT q.is_archived AND ${mode}='replace_empty' RETURNING q.id
      ), stored AS (
        INSERT INTO stored_files (id,file_name,mime_type,file_data,file_size,is_private,paper_id)
        SELECT r.id,r.file_name,r.mime_type,decode(r.data,'base64'),r.file_size,true,a.id FROM requested r CROSS JOIN allowed a RETURNING id
      ), inserted AS (
        INSERT INTO questions (exam_id,question_text,image_url,option_a,option_b,option_c,option_d,option_e,correct_option,order_index,points)
        SELECT a.id,r.question_text,'/api/files/'||r.id||'/'||r.file_name,'(1)','(2)','(3)','(4)','(5)',r.correct_option,a.first_order+r.position,1
        FROM requested r JOIN stored f ON f.id=r.id CROSS JOIN allowed a RETURNING id
      ), updated AS (
        UPDATE papers p SET part1_max=CASE WHEN p.delivery_mode='online' AND NOT EXISTS(SELECT 1 FROM exam_attempts WHERE exam_id=p.id) AND NOT EXISTS(SELECT 1 FROM paper_marks WHERE paper_id=p.id AND part1_score IS NOT NULL) THEN a.existing_points+${images.length} ELSE p.part1_max END,
          option_count=5,questions_revision=p.questions_revision+1,updated_at=now() FROM allowed a WHERE p.id=a.id RETURNING p.id
      ) SELECT (SELECT count(*)::int FROM inserted) AS imported,(SELECT count(*)::int FROM updated) AS updated`,
    ]);
    if (result[0]?.updated !== 1)
      throw new PaperError(
        'Import was not saved. Reload this paper, keep Part I included, and append to authored questions. The final question count must be 200 or fewer.',
        409
      );
    return {
      imported: result[0].imported,
      ignoredFiles: parsed.ignoredFiles,
      paper: await ownedPaper(paper.id, user.id),
    };
  });
}
