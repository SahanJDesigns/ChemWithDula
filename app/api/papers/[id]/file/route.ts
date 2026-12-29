import { sql } from '@/lib/db';
import { saveFileToNeon } from '@/lib/file-storage';
import { ownedPaper,paperResponse,paperUser,PaperError } from '@/lib/papers-server';
export async function POST(req:Request,{params}:{params:{id:string}}) {return paperResponse(async()=>{
  const user=await paperUser(true),paper=await ownedPaper(params.id,user.id),form=await req.formData(),file=form.get('file');
  const part = new URL(req.url).searchParams.get('part') === '2' ? 2 : 1;
  if (part === 1 && paper.part1_max === 0) throw new PaperError('This paper does not include Part I.');
  if (part === 2 && paper.part2_max === 0) throw new PaperError('This paper does not include Part II.');
  if (!file||typeof file==='string'||file.type!=='application/pdf'||file.size===0||file.size>25*1024*1024) throw new PaperError('Choose a PDF file up to 25 MB.');
  const buffer=Buffer.from(await file.arrayBuffer());
  if (buffer.subarray(0,5).toString()!=='%PDF-') throw new PaperError('This is not a valid PDF file.');
  const saved=await saveFileToNeon({fileName:file.name,mimeType:'application/pdf',buffer,isPrivate:true});
  if (part===2) await sql`UPDATE papers SET part2_pdf_url=${saved.url},updated_at=now() WHERE id=${paper.id} AND teacher_id=${user.id}`;
  else await sql`UPDATE papers SET pdf_url=${saved.url},updated_at=now() WHERE id=${paper.id} AND teacher_id=${user.id}`;
  return {pdf_url:saved.url,part};
});}
