import { part2Details, uploadPart2 } from '@/lib/paper-submissions';
export const dynamic = 'force-dynamic';
type Context = { params: { id: string; paperId: string } };
export function GET(_req: Request, { params }: Context) {
  return part2Details(params.id, params.paperId);
}
export function POST(req: Request, { params }: Context) {
  return uploadPart2(req, params.id, params.paperId);
}
