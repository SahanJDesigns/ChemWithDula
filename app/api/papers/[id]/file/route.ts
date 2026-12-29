import { sql } from '@/lib/db';
import { saveFileToNeon } from '@/lib/file-storage';
import { ownedPaper, paperResponse, paperUser, PaperError } from '@/lib/papers-server';
export async function POST(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id);
    if (new URL(req.url).searchParams.get('part') !== '2')
      throw new PaperError(
        'Part I uses MCQ images imported from a ZIP. PDF uploads are available for Part II.'
      );
    if (paper.part2_max === 0) throw new PaperError('This paper does not include Part II.');
    const form = await req.formData(),
      file = form.get('file');
    if (
      !file ||
      typeof file === 'string' ||
      file.type !== 'application/pdf' ||
      file.size === 0 ||
      file.size > 25 * 1024 * 1024
    )
      throw new PaperError('Choose a PDF file up to 25 MB.');
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.subarray(0, 5).toString() !== '%PDF-')
      throw new PaperError('This is not a valid PDF file.');
    const saved = await saveFileToNeon({
      fileName: file.name,
      mimeType: 'application/pdf',
      buffer,
      isPrivate: true,
      paperId: paper.id,
    });
    await sql`UPDATE papers SET part2_pdf_url=${saved.url},updated_at=now() WHERE id=${paper.id} AND teacher_id=${user.id}`;
    return { pdf_url: saved.url, part: 2 };
  });
}
