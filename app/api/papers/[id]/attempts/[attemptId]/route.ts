import { sql } from '@/lib/db';
import { ownedPaper,paperResponse,paperUser,PaperError } from '@/lib/papers-server';
import { isUuid } from '@/lib/progress';
export const dynamic='force-dynamic';
export async function GET(_req:Request,{params}:{params:{id:string;attemptId:string}}){return paperResponse(async()=>{
  const user=await paperUser(true),paper=await ownedPaper(params.id,user.id);
  if(!isUuid(params.attemptId))throw new PaperError('Invalid attempt.');
  const [attempt]=await sql`SELECT a.*,u.full_name,u.school FROM exam_attempts a JOIN users u ON u.id=a.student_id WHERE a.id=${params.attemptId} AND a.exam_id=${paper.id}`;
  if(!attempt)throw new PaperError('Attempt not found.',404);
  const answers=await sql`SELECT q.id AS question_id,q.order_index,q.question_text,q.correct_option,q.points,a.selected_option,
    (a.selected_option=q.correct_option) AS is_correct FROM questions q LEFT JOIN student_answers a ON a.question_id=q.id AND a.attempt_id=${attempt.id}
    WHERE q.exam_id=${paper.id} ORDER BY q.order_index,q.id`;
  return {attempt,answers};
});}
