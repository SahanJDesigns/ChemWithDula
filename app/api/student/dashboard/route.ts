import { sql } from '@/lib/db';
import { PaperError, paperResponse, paperUser } from '@/lib/papers-server';
import { buildStudentDashboard, DashboardPaper } from '@/lib/student-dashboard';
import { StudentGroup } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  return paperResponse(async () => {
    const user = await paperUser();
    if (user.role !== 'student') throw new PaperError('Student access required.', 403);
    const [classes, papers] = await Promise.all([
      sql`SELECT g.id,g.name,g.teacher_id,g.created_at,u.full_name AS teacher_name,
        (SELECT count(*)::int FROM paper_groups pg JOIN papers p ON p.id=pg.paper_id WHERE pg.group_id=g.id AND p.is_published) AS paper_count,
        (SELECT count(*)::int FROM paper_groups pg JOIN papers p ON p.id=pg.paper_id WHERE pg.group_id=g.id AND p.is_published AND (p.part1_max>0 AND p.delivery_mode='online' OR p.part2_max>0 AND p.part2_delivery_mode='online')) AS online_count,
        (SELECT count(*)::int FROM paper_groups pg JOIN papers p ON p.id=pg.paper_id WHERE pg.group_id=g.id AND p.is_published AND (p.part1_max>0 AND p.delivery_mode='physical' OR p.part2_max>0 AND p.part2_delivery_mode='physical')) AS physical_count
        FROM student_groups g JOIN student_group_members gm ON gm.group_id=g.id AND gm.student_id=${user.id}
        JOIN users u ON u.id=g.teacher_id ORDER BY g.name,g.id`,
      sql`SELECT p.id,p.title,p.delivery_mode,p.paper_date::text AS paper_date,p.created_at,
        p.part1_max::float8 AS part1_max,p.part2_max::float8 AS part2_max,p.duration_minutes,p.start_time,p.end_time,
        p.part2_delivery_mode,p.part2_start_time,p.part2_end_time,submission.submitted_at AS part2_submitted_at,
        a.id AS attempt_id,a.started_at AS attempt_started_at,a.submitted_at,
        s.part1_score::float8 AS part1_score,s.part2_score::float8 AS part2_score,
        (SELECT json_agg(json_build_object('id',g.id,'name',g.name) ORDER BY g.name,g.id)
          FROM paper_groups pg JOIN student_groups g ON g.id=pg.group_id
          JOIN student_group_members gm ON gm.group_id=g.id AND gm.student_id=${user.id} WHERE pg.paper_id=p.id) AS classes
        FROM papers p LEFT JOIN exam_attempts a ON a.exam_id=p.id AND a.student_id=${user.id}
        LEFT JOIN paper_scores s ON s.paper_id=p.id AND s.student_id=${user.id}
        LEFT JOIN LATERAL (SELECT submitted_at FROM paper_part2_submissions WHERE paper_id=p.id AND student_id=${user.id} ORDER BY submitted_at DESC,id DESC LIMIT 1) submission ON true
        WHERE p.is_published AND EXISTS (SELECT 1 FROM paper_groups pg JOIN student_group_members gm ON gm.group_id=pg.group_id
          WHERE pg.paper_id=p.id AND gm.student_id=${user.id})`,
    ]);
    return buildStudentDashboard(classes as StudentGroup[], papers as DashboardPaper[]);
  });
}
