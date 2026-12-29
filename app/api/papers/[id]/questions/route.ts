import { sql } from '@/lib/db';
import { ownedPaper, paperResponse, paperUser, PaperError } from '@/lib/papers-server';
import { savePaperQuestions } from '@/lib/paper-questions';

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id);
    return savePaperQuestions(paper, user.id, await req.json());
  });
}
export async function POST(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id),
      body = await req.json(),
      count = body?.question_count;
    if (paper.part1_max === 0) throw new PaperError('This paper does not include Part I.');
    if (!Number.isInteger(count) || count < 1 || count > 200)
      throw new PaperError('Choose 1-200 Part I questions.');
    const [, rows] = await sql.transaction([
      sql`SELECT id FROM papers WHERE id=${paper.id} FOR UPDATE`,
      sql`WITH allowed AS (SELECT id FROM papers WHERE id=${paper.id} AND questions_revision=${paper.questions_revision}
        AND NOT EXISTS(SELECT 1 FROM questions WHERE exam_id=${paper.id} AND NOT is_archived)),
      generated AS (INSERT INTO questions (exam_id,question_text,option_a,option_b,option_c,option_d,option_e,correct_option,order_index,points)
        SELECT a.id,'Question '||n,'(1)','(2)','(3)','(4)','(5)',NULL,n-1,1 FROM allowed a CROSS JOIN generate_series(1,${count}::int) n RETURNING id),
      updated AS (UPDATE papers SET questions_revision=questions_revision+1 WHERE id IN (SELECT id FROM allowed) RETURNING id)
      SELECT count(*)::int AS created FROM generated`,
    ]);
    if (!rows[0]?.created)
      throw new PaperError(
        'Part I already has questions or was edited elsewhere. Reload the paper.',
        409
      );
    return { created: rows[0].created };
  });
}
