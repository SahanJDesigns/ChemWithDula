import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/profile-server';
import { sql } from '@/lib/db';
import { isUuid } from '@/lib/progress';
export default async function Page({ params }: { params: { id: string } }) {
  const user = await getCurrentProfile();
  if (!user) redirect('/');
  if (!isUuid(params.id)) redirect('/student/classes');
  const [link] =
    await sql`SELECT pg.group_id FROM paper_groups pg JOIN student_group_members gm ON gm.group_id=pg.group_id WHERE pg.paper_id=${params.id} AND gm.student_id=${user.id} ORDER BY pg.group_id LIMIT 1`;
  if (link) redirect(`/student/groups/${link.group_id}/exams/${params.id}`);
  redirect('/student/classes');
}
