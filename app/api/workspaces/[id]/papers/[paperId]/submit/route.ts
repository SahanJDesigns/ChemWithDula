import { accessiblePaper,paperResponse,paperUser,PaperError } from '@/lib/papers-server';
import { onlinePaperSession,submitPaperAttempt } from '@/lib/paper-attempts';
export async function POST(_req:Request,{params}:{params:{id:string;paperId:string}}) {
  return paperResponse(async()=>{
    const user=await paperUser(),paper=await accessiblePaper(params.id,params.paperId,user);
    if (paper.delivery_mode!=='online' || user.role!=='student') throw new PaperError('This paper is not an online student exam.',403);
    await submitPaperAttempt(paper.id,user.id);
    return onlinePaperSession(params.id,paper.id,user);
  });
}
