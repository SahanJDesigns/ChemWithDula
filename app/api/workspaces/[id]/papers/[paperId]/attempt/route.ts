import { paperResponse, paperUser } from '@/lib/papers-server';
import { onlinePaperSession, savePaperAnswers } from '@/lib/paper-attempts';
type Context = { params: { id: string; paperId: string } };
export const dynamic = 'force-dynamic';
export async function GET(_req: Request, { params }: Context) {
  return paperResponse(async () =>
    onlinePaperSession(params.id, params.paperId, await paperUser())
  );
}
export async function POST(_req: Request, { params }: Context) {
  return paperResponse(async () =>
    onlinePaperSession(params.id, params.paperId, await paperUser(), true)
  );
}
export async function PUT(req: Request, { params }: Context) {
  return paperResponse(async () =>
    savePaperAnswers(params.id, params.paperId, await paperUser(), (await req.json())?.answers)
  );
}
