import { sql } from '@/lib/db';
import {
  accessiblePaper,
  ownedPaper,
  paperResponse,
  paperUser,
  PaperError,
  studentPaperView,
} from '@/lib/papers-server';
import { partAvailability } from '@/lib/paper-parts';

export async function part2Context(groupId: string, paperId: string) {
  const user = await paperUser();
  if (user.role !== 'student') throw new PaperError('Student access required.', 403);
  const paper = await accessiblePaper(groupId, paperId, user);
  if (paper.part2_max === 0 || paper.part2_delivery_mode !== 'online')
    throw new PaperError('This paper does not have online Part II.');
  return { user, paper };
}
export function part2Details(groupId: string, paperId: string) {
  return paperResponse(async () => {
    const { user, paper } = await part2Context(groupId, paperId);
    const submissions =
      await sql`SELECT id,student_id,file_id,file_name,file_size,submitted_at,question_pdf_url FROM paper_part2_submissions
      WHERE paper_id=${paper.id} AND student_id=${user.id} ORDER BY submitted_at DESC,id DESC LIMIT 50`;
    const { pdf_url, ...details } = studentPaperView(paper);
    if (submissions.length && partAvailability(paper, 2) !== 'open')
      details.part2_pdf_url = submissions[0].question_pdf_url || paper.part2_pdf_url;
    return { paper: details, submissions, availability: partAvailability(paper, 2) };
  });
}
export function uploadPart2(req: Request, groupId: string, paperId: string) {
  return paperResponse(async () => {
    const { user, paper } = await part2Context(groupId, paperId);
    const state = partAvailability(paper, 2);
    if (state !== 'open')
      throw new PaperError(
        state === 'scheduled' ? 'Part II has not opened yet.' : 'Part II is closed.',
        409
      );
    const form = await req.formData(),
      file = form.get('file');
    const suppliedPdf = form.get('question_pdf_url');
    const questionPdf =
      suppliedPdf === null
        ? paper.part2_pdf_url
        : typeof suppliedPdf === 'string'
          ? suppliedPdf || null
          : undefined;
    if (questionPdf === undefined) throw new PaperError('Invalid question paper reference.');
    if (questionPdf && questionPdf !== paper.part2_pdf_url) {
      const match = questionPdf.match(/^\/api\/files\/([0-9a-f-]{36})\//i);
      const [original] = match
        ? await sql`SELECT id FROM stored_files WHERE id=${match[1]} AND paper_id=${paper.id} AND mime_type='application/pdf'`
        : [];
      if (!original) throw new PaperError('This question PDF does not belong to the paper.');
    }
    if (
      !file ||
      typeof file === 'string' ||
      file.type !== 'application/pdf' ||
      !file.size ||
      file.size > 25 * 1024 * 1024
    )
      throw new PaperError('Choose a PDF file up to 25 MB.');
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.subarray(0, 5).toString() !== '%PDF-')
      throw new PaperError('This is not a valid PDF file.');
    const name = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 200) || 'part-ii.pdf';
    // Recheck access and the deadline atomically. Each replacement stays private.
    const [submission] = await sql`WITH allowed AS (
      SELECT p.id FROM papers p WHERE p.id=${paper.id} AND p.is_published AND p.part2_max>0 AND p.part2_delivery_mode='online'
        AND now()>=coalesce(p.part2_start_time,'-infinity'::timestamptz) AND now()<coalesce(p.part2_end_time,'infinity'::timestamptz)
        AND public.student_can_access_paper(p.id,${user.id}::uuid)
    ), stored AS (
      INSERT INTO stored_files (file_name,mime_type,file_data,file_size,is_private)
      SELECT ${name},'application/pdf',${buffer},${buffer.length},true FROM allowed RETURNING id
    ) INSERT INTO paper_part2_submissions (paper_id,student_id,file_id,file_name,file_size,question_pdf_url)
      SELECT allowed.id,${user.id}::uuid,stored.id,${name},${buffer.length},${questionPdf} FROM allowed CROSS JOIN stored
      RETURNING id,student_id,file_id,file_name,file_size,submitted_at,question_pdf_url`;
    if (!submission)
      throw new PaperError(
        'Part II closed or your access changed before the upload completed.',
        409
      );
    return { submission };
  });
}
export function teacherPart2Submissions(paperId: string) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(paperId, user.id);
    const submissions =
      await sql`SELECT s.id,s.student_id,s.file_id,s.file_name,s.file_size,s.submitted_at,u.full_name,u.email
      FROM paper_part2_submissions s JOIN users u ON u.id=s.student_id WHERE s.paper_id=${paper.id}
      ORDER BY s.submitted_at DESC,s.id DESC LIMIT 500`;
    return { submissions };
  });
}
