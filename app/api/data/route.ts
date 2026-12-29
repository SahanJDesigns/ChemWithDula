import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/profile-server';
import { toUserProfile } from '@/lib/user-profile';

// Authentication clients may read their own public account fields. Exam CRUD
// now has dedicated paper/group endpoints; generic queries cannot expose keys.
export async function POST(req: Request) {
  const user = await getCurrentProfile();
  if (!user) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
  const body = await req.json();
  if (!['users', 'profiles'].includes(body.table))
    return NextResponse.json({ error: 'Use the group paper workspace API.' }, { status: 410 });
  if (body.action !== 'select')
    return NextResponse.json(
      { error: 'Use the profile editor to update account details.' },
      { status: 403 }
    );
  if (!Array.isArray(body.filters ?? []))
    return NextResponse.json({ error: 'Invalid filters.' }, { status: 400 });
  const filters = body.filters ?? [];
  if (filters.some((filter: { column: string }) => !filter || filter.column !== 'id'))
    return NextResponse.json({ error: 'Only your own account can be queried.' }, { status: 400 });
  const matches = filters.every(
    (filter: { operator: string; value: unknown }) =>
      filter.operator === 'eq' && filter.value === user.id
  );
  return NextResponse.json({ data: matches ? [toUserProfile(user)] : [], error: null });
}
