import { getAuthUser } from '@/lib/auth-server';
import { sql } from '@/lib/db';
import { StudentProfile } from '@/lib/types';
import { USER_PROFILE_SELECT } from '@/lib/user-profile';

export async function getCurrentProfile(): Promise<StudentProfile | null> {
  const user = await getAuthUser();
  if (!user) return null;
  const [profile] = await sql(`SELECT ${USER_PROFILE_SELECT} FROM users WHERE id = $1`, [user.id]);
  return (profile as StudentProfile) || null;
}
