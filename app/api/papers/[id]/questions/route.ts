import { sql } from '@/lib/db';
import { ownedPaper,paperResponse,paperUser,PaperError } from '@/lib/papers-server';
import { isUuid } from '@/lib/progress';
export async function PUT(req:Request,{params}:{params:{id:string}}) {return paperResponse(async()=>{
  const user=await paperUser(true),paper=await ownedPaper(params.id,user.id);
  if (paper.part1_max===0) throw new PaperError('This paper does not include Part I.');
  const body=await req.json(),questions=body?.questions;
  if (!Array.isArray(questions)||!questions.length||questions.length>200) throw new PaperError('Send 1–200 questions.');
  const [count]=await sql`SELECT count(*)::int AS count FROM questions WHERE exam_id=${paper.id} AND id=ANY(${questions.map(q=>q.id)}::uuid[])`;
  if (count.count!==questions.length) throw new PaperError('Question list is invalid.');
  for (const q of questions) {
    if (!isUuid(q.id)||(q.correct_option!==null&&!['a','b','c','d','e'].includes(q.correct_option))||typeof q.question_text!=='string'||q.question_text.length>10000) throw new PaperError('Enter valid question details and answer keys.');
    for (const option of ['a','b','c','d','e']) if (typeof q[`option_${option}`]!=='string'||q[`option_${option}`].length>2000) throw new PaperError('Enter valid answer options.');
  }
  const [history]=await sql`SELECT EXISTS(SELECT 1 FROM exam_attempts WHERE exam_id=${paper.id}) AS recorded`;
  if ((paper.delivery_mode==='online'||history.recorded) && paper.is_published && questions.some(q=>q.correct_option===null)) throw new PaperError('Unpublish the paper before clearing an answer key.');
  // Existing grading triggers recalculate submitted attempts when keys change.
  await sql`UPDATE questions q SET question_text=edited.question_text,option_a=edited.option_a,option_b=edited.option_b,
    option_c=edited.option_c,option_d=edited.option_d,option_e=edited.option_e,correct_option=edited.correct_option
    FROM jsonb_to_recordset(${JSON.stringify(questions)}::jsonb) AS edited(id uuid,question_text text,option_a text,option_b text,option_c text,option_d text,option_e text,correct_option text)
    WHERE q.id=edited.id AND q.exam_id=${paper.id}`;
  return {saved:questions.length};
});}
export async function POST(req:Request,{params}:{params:{id:string}}) {return paperResponse(async()=>{
  const user=await paperUser(true),paper=await ownedPaper(params.id,user.id),body=await req.json(),count=body?.question_count;
  if (paper.part1_max===0) throw new PaperError('This paper does not include Part I.');
  if (!Number.isInteger(count)||count<1||count>200) throw new PaperError('Choose 1-200 Part I questions.');
  const [existing]=await sql`SELECT count(*)::int AS count FROM questions WHERE exam_id=${paper.id}`;
  if (existing.count) throw new PaperError('Part I already has an answer key. Edit the existing questions.',409);
  await sql`INSERT INTO questions (exam_id,question_text,option_a,option_b,option_c,option_d,option_e,correct_option,order_index,points)
    SELECT ${paper.id}::uuid,'Question '||n,'(1)','(2)','(3)','(4)','(5)',NULL,n-1,1 FROM generate_series(1,${count}::int) n`;
  return {created:count};
});}
