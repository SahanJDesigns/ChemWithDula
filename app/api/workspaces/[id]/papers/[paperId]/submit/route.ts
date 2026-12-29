import { accessiblePaper, paperResponse, paperUser, PaperError } from '@/lib/papers-server';
import { onlinePaperSession, submitPaperAttempt } from '@/lib/paper-attempts';
export async function POST(_req: Request, { params }: { params: { id: string; paperId: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(),
      paper = await accessiblePaper(params.id, params.paperId, user);
    if (user.role !== 'student')
      throw new PaperError('Only students can submit an online attempt.', 403);
    if (paper.part1_max === 0) throw new PaperError('This paper does not include Part I.');
    await submitPaperAttempt(paper.id, user.id);
    return onlinePaperSession(params.id, paper.id, user);
  });
}
