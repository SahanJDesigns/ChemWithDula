import { saveFileToNeon } from '@/lib/file-storage';
import { imageMime } from '@/lib/mcq-zip';
import { ownedPaper, paperResponse, paperUser, PaperError } from '@/lib/papers-server';

export async function POST(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id);
    if (paper.part1_max === 0 || paper.delivery_mode !== 'online')
      throw new PaperError('Online Part I is required to edit question images.');
    const form = await req.formData(),
      file = form.get('file');
    if (!file || typeof file === 'string' || !file.size || file.size > 5 * 1024 * 1024)
      throw new PaperError('Choose a question image up to 5 MB.');
    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = imageMime(buffer, file.name.split('.').pop()?.toLowerCase() || '');
    if (!mimeType) throw new PaperError('Choose a valid PNG, JPEG, GIF, or WebP image.');
    const saved = await saveFileToNeon({
      fileName: `question-image.${file.name.split('.').pop()?.toLowerCase()}`,
      mimeType,
      buffer,
      isPrivate: true,
      paperId: paper.id,
    });
    return { image_url: saved.url };
  });
}
