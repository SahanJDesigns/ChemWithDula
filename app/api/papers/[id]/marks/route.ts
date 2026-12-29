import { sql } from '@/lib/db';
import { ownedPaper,paperResponse,paperUser,PaperError } from '@/lib/papers-server';
import { isUuid } from '@/lib/progress';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:{id:string}}) {return paperResponse(async()=>{
  const user=await paperUser(true),paper=await ownedPaper(params.id,user.id);
  const query=new URL(req.url).searchParams,pattern=`%${query.get('q')?.trim().slice(0,200)||''}%`,group=query.get('group_id');
  const marks=await sql`SELECT u.id AS student_id,u.full_name,u.school,u.email,u.avatar_url,
    s.part1_score::float8 AS part1_score,s.part2_score::float8 AS part2_score,s.part1_source
    FROM users u LEFT JOIN paper_scores s ON s.student_id=u.id AND s.paper_id=${paper.id}
    WHERE u.role='student' AND EXISTS (SELECT 1 FROM student_group_members gm JOIN paper_groups pg ON pg.group_id=gm.group_id
      WHERE gm.student_id=u.id AND pg.paper_id=${paper.id} AND (${group}::text IS NULL OR gm.group_id::text=${group}))
      AND (u.full_name ILIKE ${pattern} OR u.school ILIKE ${pattern} OR u.email ILIKE ${pattern} OR u.phone ILIKE ${pattern})
    ORDER BY u.full_name,u.id LIMIT 200`;
  return {paper,marks};
});}
export async function PUT(req:Request,{params}:{params:{id:string}}) {return paperResponse(async()=>{
  const user=await paperUser(true),paper=await ownedPaper(params.id,user.id),body=await req.json();
  if (!isUuid(body?.student_id)) throw new PaperError('Choose a student.');
  const [eligible]=await sql`SELECT u.id FROM users u WHERE u.id=${body.student_id} AND u.role='student'
    AND EXISTS (SELECT 1 FROM student_group_members gm JOIN paper_groups pg ON pg.group_id=gm.group_id
      WHERE gm.student_id=u.id AND pg.paper_id=${paper.id})`;
  if (!eligible) throw new PaperError('This student is not in a group assigned to the paper.',403);
  for (const key of ['part1_score','part2_score']) {
    const maximum=key==='part1_score'?paper.part1_max:paper.part2_max,value=body[key];
    if (value!==null && (typeof value!=='number'||!Number.isFinite(value)||value<0||value>maximum)) throw new PaperError('Enter valid marks within the paper maximums, or leave them blank.');
    if (key==='part2_score'&&paper.part2_max===0&&value!==null) throw new PaperError('This paper has no Part II.');
  }
  const [existing]=await sql`SELECT * FROM paper_marks WHERE paper_id=${paper.id} AND student_id=${eligible.id}`;
  const part1=paper.delivery_mode==='online'?(existing?.part1_score ?? null):body.part1_score;
  if (part1===null && body.part2_score===null) {
    await sql`DELETE FROM paper_marks WHERE paper_id=${paper.id} AND student_id=${eligible.id}`;
  } else {
    await sql`INSERT INTO paper_marks (paper_id,student_id,part1_score,part2_score) VALUES (${paper.id},${eligible.id},${part1},${body.part2_score})
      ON CONFLICT (paper_id,student_id) DO UPDATE SET part1_score=EXCLUDED.part1_score,part2_score=EXCLUDED.part2_score,updated_at=now()`;
  }
  return {saved:true};
});}
