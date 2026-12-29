import { sql } from '@/lib/db';
import { isUuid } from '@/lib/progress';

export class GroupAccessError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

export function parseGroupIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100 || value.some((id) => !isUuid(id))) {
    throw new GroupAccessError('Choose valid student groups.');
  }
  return [...new Set(value)] as string[];
}

export async function requireOwnedGroups(teacherId: string, ids: string[]) {
  const groups =
    await sql`SELECT id FROM student_groups WHERE teacher_id = ${teacherId} AND id = ANY(${ids}::uuid[])`;
  if (groups.length !== ids.length)
    throw new GroupAccessError('Choose groups that belong to you.', 403);
}
