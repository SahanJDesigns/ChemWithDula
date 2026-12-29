import { sql } from '@/lib/db';
import { ownedPaper, paperResponse, paperUser, PaperError } from '@/lib/papers-server';
import { isUuid } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id);
    const query = new URL(req.url).searchParams;
    const group = query.get('group_id') || null,
      pattern = `%${query.get('q')?.trim().slice(0, 200) || ''}%`;
    if (group && (!isUuid(group) || !paper.groups.some((item) => item.id === group)))
      throw new PaperError('Choose a group assigned to this paper.', 404);
    const marks = await sql`SELECT u.id AS student_id,u.full_name,u.school,u.email,u.avatar_url,
      s.part1_score::float8 AS part1_score,s.part2_score::float8 AS part2_score,s.part1_source,
      CASE WHEN a.submitted_at IS NOT NULL OR a.is_graded THEN CASE WHEN a.total_points>0 THEN round(a.score::numeric*${paper.part1_max}/a.total_points,2) ELSE a.score END END::float8 AS automatic_part1_score
      FROM users u LEFT JOIN paper_scores s ON s.student_id=u.id AND s.paper_id=${paper.id}
      LEFT JOIN exam_attempts a ON a.student_id=u.id AND a.exam_id=${paper.id}
      WHERE u.role='student' AND EXISTS (SELECT 1 FROM student_group_members gm JOIN paper_groups pg ON pg.group_id=gm.group_id
        WHERE gm.student_id=u.id AND pg.paper_id=${paper.id} AND (${group}::text IS NULL OR gm.group_id::text=${group}))
        AND (u.full_name ILIKE ${pattern} OR u.school ILIKE ${pattern} OR u.email ILIKE ${pattern} OR u.phone ILIKE ${pattern})
      ORDER BY u.full_name,u.id`;
    return { paper, marks };
  });
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id),
      body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || !isUuid(body.student_id))
      throw new PaperError('Choose a student.');
    if (
      Object.keys(body).some((key) => !['student_id', 'part1_score', 'part2_score'].includes(key))
    )
      throw new PaperError('Provide student marks only.');
    const hasPart1 = Object.prototype.hasOwnProperty.call(body, 'part1_score');
    const hasPart2 = Object.prototype.hasOwnProperty.call(body, 'part2_score');
    if (!hasPart1 && !hasPart2) throw new PaperError('Enter a Part I or Part II mark.');
    for (const [key, maximum, part] of [
      ['part1_score', paper.part1_max, 'Part I'],
      ['part2_score', paper.part2_max, 'Part II'],
    ] as const) {
      if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
      const value = body[key];
      if (
        value !== null &&
        (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > maximum)
      )
        throw new PaperError(`Enter a valid ${part} mark from 0 to ${maximum}, or leave it blank.`);
      if (maximum === 0 && value !== null)
        throw new PaperError(`This paper does not include ${part}.`);
    }
    const part1 = hasPart1 ? body.part1_score : null,
      part2 = hasPart2 ? body.part2_score : null;
    // Serialize edits for a student. An omitted part keeps its current value;
    // editing only Part II does not override an automatic Part I score.
    const [, saved] = await sql.transaction([
      sql`SELECT id FROM users WHERE id=${body.student_id} FOR UPDATE`,
      sql`WITH next_values AS (
        SELECT u.id AS student_id,
          CASE WHEN ${hasPart1} THEN ${part1}::numeric ELSE m.part1_score END AS part1_score,
          CASE WHEN ${hasPart2} THEN ${part2}::numeric ELSE m.part2_score END AS part2_score
        FROM users u LEFT JOIN paper_marks m ON m.student_id=u.id AND m.paper_id=${paper.id}
        WHERE u.id=${body.student_id} AND u.role='student' AND EXISTS (
          SELECT 1 FROM student_group_members gm JOIN paper_groups pg ON pg.group_id=gm.group_id
          WHERE gm.student_id=u.id AND pg.paper_id=${paper.id})
      ), removed AS (
        DELETE FROM paper_marks m USING next_values n WHERE m.paper_id=${paper.id} AND m.student_id=n.student_id
          AND n.part1_score IS NULL AND n.part2_score IS NULL RETURNING m.student_id
      ), written AS (
        INSERT INTO paper_marks (paper_id,student_id,part1_score,part2_score)
        SELECT ${paper.id}::uuid,n.student_id,n.part1_score,n.part2_score FROM next_values n
          WHERE n.part1_score IS NOT NULL OR n.part2_score IS NOT NULL
        ON CONFLICT (paper_id,student_id) DO UPDATE SET part1_score=EXCLUDED.part1_score,part2_score=EXCLUDED.part2_score,updated_at=now()
        RETURNING student_id
      ) SELECT student_id FROM next_values`,
    ]);
    if (!saved.length)
      throw new PaperError('This student is not in a group assigned to the paper.', 403);
    const [effective] =
      await sql`SELECT part1_score::float8 AS part1_score,part2_score::float8 AS part2_score,part1_source
      FROM paper_scores WHERE paper_id=${paper.id} AND student_id=${body.student_id}`;
    return {
      saved: true,
      part1_score: effective?.part1_score ?? null,
      part2_score: effective?.part2_score ?? null,
      part1_source: effective?.part1_source ?? null,
    };
  });
}
