import { getAuthUser } from '@/lib/auth-server';
import { sql } from '@/lib/db';
import { StudentProfile } from '@/lib/types';

export async function getCurrentProfile(): Promise<StudentProfile | null> {
  const user = await getAuthUser();
  if (!user) return null;
  const [profile] = await sql`
    SELECT p.*, u.email FROM profiles p JOIN users u ON u.id = p.id
    WHERE p.id = ${user.id}
  `;
  return (profile as StudentProfile) || null;
}
