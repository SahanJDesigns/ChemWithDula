import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';
import { parseGroupIds, requireOwnedGroups, GroupAccessError } from '@/lib/groups-server';
import { Paper } from '@/lib/types';

export class PaperError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}
export async function paperResponse(action: () => Promise<unknown>) {
  try {
    const result = await action();
    return result instanceof Response ? result : NextResponse.json(result);
  } catch (error) {
    if (error instanceof PaperError || error instanceof GroupAccessError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    const code = (error as { code?: string }).code;
    if (['23514', '22007', '22008', '22P02', 'P0001'].includes(code || ''))
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Invalid paper details.' },
        { status: 400 }
      );
    console.error('Paper request failed:', error);
    return NextResponse.json({ error: 'Unable to complete this paper request.' }, { status: 500 });
  }
}
export async function paperUser(teacher = false) {
  const user = await getCurrentProfile();
  if (!user) throw new PaperError('Sign in to continue.', 401);
  if (teacher && user.role !== 'teacher') throw new PaperError('Teacher access required.', 403);
  return user;
}
export async function ownedPaper(id: string, teacherId: string) {
  if (!isUuid(id)) throw new PaperError('Invalid paper.');
  const [paper] =
    await sql`SELECT p.*,p.paper_date::text AS paper_date,p.part1_max::float8 AS part1_max,p.part2_max::float8 AS part2_max,
    (SELECT count(*)::int FROM questions q WHERE q.exam_id=p.id AND NOT q.is_archived) AS question_count,
    (SELECT coalesce(sum(q.points),0)::float8 FROM questions q WHERE q.exam_id=p.id AND NOT q.is_archived) AS question_maximum,
    coalesce((SELECT json_agg(json_build_object('id',g.id,'name',g.name) ORDER BY g.name)
      FROM paper_groups pg JOIN student_groups g ON g.id=pg.group_id WHERE pg.paper_id=p.id),'[]'::json) AS groups
    FROM papers p WHERE p.id=${id} AND p.teacher_id=${teacherId}`;
  if (!paper) throw new PaperError('Paper not found.', 404);
  return paper as Paper;
}
export async function accessibleGroup(id: string, user: { id: string; role: string }) {
  if (!isUuid(id)) throw new PaperError('Invalid group.');
  const [group] =
    await sql`SELECT g.*,u.full_name AS teacher_name FROM student_groups g JOIN users u ON u.id=g.teacher_id
    WHERE g.id=${id} AND (${user.role === 'teacher'}=true AND g.teacher_id=${user.id}
      OR ${user.role === 'student'}=true AND EXISTS (SELECT 1 FROM student_group_members gm WHERE gm.group_id=g.id AND gm.student_id=${user.id}))`;
  if (!group) throw new PaperError('Group not found.', 404);
  return group;
}
export async function accessiblePaper(
  groupId: string,
  id: string,
  user: { id: string; role: string }
) {
  await accessibleGroup(groupId, user);
  if (!isUuid(id)) throw new PaperError('Invalid paper.');
  const [paper] =
    await sql`SELECT p.*,p.paper_date::text AS paper_date,p.part1_max::float8 AS part1_max,p.part2_max::float8 AS part2_max
    FROM papers p JOIN paper_groups pg ON pg.paper_id=p.id WHERE pg.group_id=${groupId} AND p.id=${id}
      AND (${user.role === 'teacher'}=true OR p.is_published=true)`;
  if (!paper) throw new PaperError('Paper not found in this group.', 404);
  return paper as Paper;
}
export function studentPaperView<
  T extends {
    part1_max?: number;
    pdf_url?: string | null;
    part2_max?: number;
    part2_pdf_url?: string | null;
    part2_start_time?: string | null;
    part2_end_time?: string | null;
  },
>(paper: T) {
  const open =
    paper.part2_max !== 0 &&
    (!paper.part2_start_time || Date.parse(paper.part2_start_time) <= Date.now()) &&
    (!paper.part2_end_time || Date.parse(paper.part2_end_time) > Date.now());
  return {
    ...paper,
    pdf_url: paper.part1_max === 0 ? null : paper.pdf_url,
    part2_pdf_url: open ? paper.part2_pdf_url : null,
  };
}
export function validatePaperDetails(body: Record<string, unknown>) {
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200)
    throw new PaperError('Enter a paper title of up to 200 characters.');
  if (body.delivery_mode !== 'online' && body.delivery_mode !== 'physical')
    throw new PaperError('Choose online or physical delivery.');
  if (
    body.part2_delivery_mode !== undefined &&
    body.part2_delivery_mode !== 'online' &&
    body.part2_delivery_mode !== 'physical'
  )
    throw new PaperError('Choose online or physical delivery for Part II.');
  if (
    typeof body.paper_date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.paper_date) ||
    !Number.isFinite(Date.parse(body.paper_date)) ||
    new Date(body.paper_date).toISOString().slice(0, 10) !== body.paper_date
  )
    throw new PaperError('Choose a valid paper date.');
  for (const [key, min] of [
    ['part1_max', 0],
    ['part2_max', 0],
  ] as const) {
    const value = body[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > 10000)
      throw new PaperError(
        `Enter a valid maximum for ${key === 'part1_max' ? 'Part I' : 'Part II'}.`
      );
  }
  if (body.part1_max === 0 && body.part2_max === 0)
    throw new PaperError('Include at least one paper part.');
  const duration = body.duration_minutes ?? 120;
  if (
    typeof duration !== 'number' ||
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 1440
  )
    throw new PaperError('Duration must be 1–1440 minutes.');
  for (const key of ['start_time', 'end_time', 'part2_start_time', 'part2_end_time'])
    if (
      body[key] &&
      (typeof body[key] !== 'string' || !Number.isFinite(Date.parse(body[key] as string)))
    )
      throw new PaperError('Choose valid availability dates.');
  for (const [start, end, part] of [
    ['start_time', 'end_time', 'Part I'],
    ['part2_start_time', 'part2_end_time', 'Part II'],
  ]) {
    if (
      body[start] &&
      body[end] &&
      Date.parse(body[start] as string) >= Date.parse(body[end] as string)
    )
      throw new PaperError(`${part}: the closing time must follow the opening time.`);
  }
  if (
    body.description !== undefined &&
    (typeof body.description !== 'string' || body.description.length > 10000)
  )
    throw new PaperError('Description must be no more than 10,000 characters.');
}
export async function savePaper(body: Record<string, any>, teacherId: string, id?: string) {
  validatePaperDetails(body);
  const existing = id ? await ownedPaper(id, teacherId) : null;
  const groupIds = parseGroupIds(body.group_ids);
  if (!groupIds.length) throw new PaperError('Assign this paper to at least one group.');
  await requireOwnedGroups(teacherId, groupIds);
  if (id && existing) {
    const part1Maximum =
      body.part1_max === 0 ? 0 : existing.part1_max > 0 ? existing.part1_max : 50;
    if (body.delivery_mode === 'physical' && body.part1_max !== part1Maximum)
      throw new PaperError(
        'Part I maximum marks are read-only in paper setup. Use Student marks to enter scores.'
      );
    if (body.part1_max === 0) {
      const [history] = await sql`SELECT EXISTS(SELECT 1 FROM exam_attempts WHERE exam_id=${id})
        OR EXISTS(SELECT 1 FROM paper_marks WHERE paper_id=${id} AND part1_score IS NOT NULL) AS recorded`;
      if (history.recorded)
        throw new PaperError(
          'Part I has attempts or marks. Keep it included to retain student access.',
          409
        );
    }
    const part2Maximum =
      body.part2_max === 0 ? 0 : existing.part2_max > 0 ? existing.part2_max : 100;
    if (body.part2_max !== part2Maximum)
      throw new PaperError(
        'Part II maximum marks are read-only in paper setup. Use Student marks to enter scores.'
      );
    if (
      body.part2_max === 0 ||
      (body.part2_delivery_mode && body.part2_delivery_mode !== existing.part2_delivery_mode)
    ) {
      const [uploads] =
        await sql`SELECT count(*)::int AS count FROM paper_part2_submissions WHERE paper_id=${id}`;
      if (uploads.count)
        throw new PaperError(
          'Part II has PDF submissions. Keep its delivery method and include it to retain student access.',
          409
        );
    }
    const changedDelivery =
      existing.delivery_mode !== body.delivery_mode || existing.part1_max === 0;
    let maximum = body.part1_max,
      published = body.is_published === true,
      generateCount = 0;
    if (body.part1_max > 0 && body.delivery_mode === 'online') {
      const [key] =
        await sql`SELECT count(*)::int AS total,count(correct_option)::int AS keyed,coalesce(sum(points),0)::float8 AS maximum FROM questions WHERE exam_id=${id} AND NOT is_archived`;
      const [history] =
        await sql`SELECT EXISTS(SELECT 1 FROM exam_attempts WHERE exam_id=${id}) OR EXISTS(SELECT 1 FROM paper_marks WHERE paper_id=${id} AND part1_score IS NOT NULL) AS recorded`;
      if (key.total) maximum = history.recorded ? existing.part1_max : key.maximum;
      else if (existing.questions_revision > 0) {
        maximum = existing.part1_max;
        if (published)
          throw new PaperError('Add questions and complete their answer key before publishing.');
      } else {
        const count = body.question_count ?? Math.round(existing.part1_max || 50);
        if (!Number.isInteger(count) || count < 1 || count > 200)
          throw new PaperError('Choose 1-200 questions for online Part I.');
        generateCount = count;
        maximum = count;
      }
      if (published && (!key.total || key.total !== key.keyed)) {
        if (changedDelivery) published = false;
        else throw new PaperError('Complete the answer key before publishing.');
      }
    }
    const [recorded] =
      await sql`SELECT max(part1_score)::float8 AS maximum FROM paper_scores WHERE paper_id=${id}`;
    if (recorded.maximum !== null && maximum < recorded.maximum)
      throw new PaperError('Part I maximum cannot be lower than an existing attempt score.');
    await sql.transaction([
      sql`UPDATE papers SET title=${body.title.trim()},description=${body.description || ''},paper_date=${body.paper_date},
        delivery_mode=${body.delivery_mode},part1_max=${maximum},part2_max=${body.part2_max},duration_minutes=${body.duration_minutes || 120},
        start_time=${body.start_time || null},end_time=${body.end_time || null},
        part2_delivery_mode=${body.part2_delivery_mode ?? existing.part2_delivery_mode},
        part2_start_time=${body.part2_start_time === undefined ? existing.part2_start_time : body.part2_start_time || null},
        part2_end_time=${body.part2_end_time === undefined ? existing.part2_end_time : body.part2_end_time || null},
        is_published=${published},updated_at=now()
        WHERE id=${id} AND teacher_id=${teacherId}`,
      sql`INSERT INTO questions (exam_id,question_text,option_a,option_b,option_c,option_d,option_e,correct_option,order_index,points)
        SELECT ${id}::uuid,'Question '||n,'(1)','(2)','(3)','(4)','(5)',NULL,n-1,1 FROM generate_series(1,${generateCount}::int) n
        WHERE NOT EXISTS (SELECT 1 FROM questions WHERE exam_id=${id} AND NOT is_archived)`,
      sql`DELETE FROM paper_groups WHERE paper_id=${id} AND teacher_id=${teacherId}`,
      sql`INSERT INTO paper_groups (paper_id,group_id,teacher_id) SELECT ${id}::uuid,g.id,g.teacher_id FROM student_groups g
        WHERE g.teacher_id=${teacherId} AND g.id=ANY(${groupIds}::uuid[])`,
    ]);
    return ownedPaper(id, teacherId);
  }
  const count = body.question_count ?? 50;
  const onlinePart1 = body.part1_max > 0 && body.delivery_mode === 'online';
  if (onlinePart1 && (!Number.isInteger(count) || count < 1 || count > 200))
    throw new PaperError('Choose 1–200 online questions.');
  const [paper] = await sql`
    WITH created AS (INSERT INTO papers (teacher_id,title,description,delivery_mode,paper_date,part1_max,part2_max,duration_minutes,start_time,end_time,
      part2_delivery_mode,part2_start_time,part2_end_time,is_published)
      VALUES (${teacherId},${body.title.trim()},${body.description || ''},${body.delivery_mode},${body.paper_date},
        ${onlinePart1 ? count : body.part1_max},${body.part2_max},${body.duration_minutes || 120},${body.start_time || null},${body.end_time || null},
        ${body.part2_delivery_mode || 'physical'},${body.part2_start_time || null},${body.part2_end_time || null},
        ${!onlinePart1 && body.is_published === true}) RETURNING *),
    assigned AS (INSERT INTO paper_groups (paper_id,group_id,teacher_id) SELECT c.id,g.id,c.teacher_id FROM created c
      JOIN student_groups g ON g.teacher_id=c.teacher_id WHERE g.id=ANY(${groupIds}::uuid[]) RETURNING paper_id),
    generated AS (INSERT INTO questions (exam_id,question_text,option_a,option_b,option_c,option_d,option_e,correct_option,order_index,points)
      SELECT c.id,'Question '||n.n,'(1)','(2)','(3)','(4)','(5)',NULL,n.n-1,1 FROM created c
      CROSS JOIN generate_series(1,${onlinePart1 ? count : 0}::int) n(n) RETURNING id)
    SELECT * FROM created`;
  return ownedPaper(paper.id, teacherId);
}

export const SCORE_STATS_SQL = `
  WITH eligible AS (
    SELECT s.* FROM paper_scores s JOIN student_group_members gm ON gm.student_id=s.student_id
    JOIN users u ON u.id=s.student_id AND u.role='student' WHERE gm.group_id=$1::uuid
  ), released AS (
    SELECT p.id,bool_or(e.part1_score IS NOT NULL AND p.part1_max>0) AS r1,bool_or(e.part2_score IS NOT NULL AND p.part2_max>0) AS r2
    FROM papers p JOIN paper_groups pg ON pg.paper_id=p.id AND pg.group_id=$1::uuid
    LEFT JOIN eligible e ON e.paper_id=p.id WHERE p.is_published=true GROUP BY p.id
  ), totals AS (
    SELECT e.*,CASE WHEN coalesce(r.r1,false) AND coalesce(r.r2,false) THEN e.part1_score+e.part2_score
      WHEN coalesce(r.r1,false) THEN e.part1_score WHEN coalesce(r.r2,false) THEN e.part2_score ELSE NULL END AS total
    FROM eligible e JOIN released r ON r.id=e.paper_id
  )`;

export async function groupProgress(groupId: string, studentId: string) {
  const points = await sql(
    `${SCORE_STATS_SQL}
    SELECT p.*,p.paper_date::text AS paper_date,p.part1_max::float8 AS part1_max,p.part2_max::float8 AS part2_max,u.full_name AS teacher_name,
      own.part1_score::float8 AS part1_score,own.part2_score::float8 AS part2_score,
      coalesce(r.r1,false) AS part1_released,coalesce(r.r2,false) AS part2_released,
      ((CASE WHEN r.r1 THEN p.part1_max ELSE 0 END)+(CASE WHEN r.r2 THEN p.part2_max ELSE 0 END))::float8 AS combined_maximum,
      own.total::float8 AS combined_score,
      stats.*
    FROM papers p JOIN paper_groups pg ON pg.paper_id=p.id AND pg.group_id=$1::uuid JOIN users u ON u.id=p.teacher_id
    JOIN released r ON r.id=p.id LEFT JOIN totals own ON own.paper_id=p.id AND own.student_id=$2::uuid
    LEFT JOIN LATERAL (SELECT avg(s.part1_score)::float8 AS part1_average,max(s.part1_score)::float8 AS part1_highest,
      avg(s.part2_score)::float8 AS part2_average,max(s.part2_score)::float8 AS part2_highest,
      avg(s.total)::float8 AS combined_average,max(s.total)::float8 AS combined_highest,
      count(s.part1_score)::int AS part1_count,count(s.part2_score)::int AS part2_count,count(s.total)::int AS combined_count
      FROM totals s WHERE s.paper_id=p.id) stats ON true
    WHERE p.is_published AND (r.r1 OR r.r2) ORDER BY p.paper_date,p.created_at,p.id`,
    [groupId, studentId]
  );
  return points.map((point) => studentPaperView(point));
}
