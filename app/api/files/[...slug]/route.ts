import { NextResponse } from 'next/server';
import { getFileFromNeon } from '@/lib/file-storage';
import fs from 'fs';
import path from 'path';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  { params }: { params: { slug: string[] } }
) {
  try {
    const slug = params.slug;
    if (!slug || slug.length === 0) {
      return new NextResponse('File not found', { status: 404 });
    }

    const fileId = isUuid(slug[0]) ? slug[0].toLowerCase() : slug[0];

    if (isUuid(fileId)) {
      // Exam PDFs and question images follow the same permissions as the exam.
      // Avatar files remain available for public profile/leaderboard rendering.
      const prefix = `/api/files/${fileId}/%`;
      const [metadata] = await sql`SELECT f.is_private,s.student_id,s.paper_id,p.teacher_id FROM stored_files f
        LEFT JOIN paper_part2_submissions s ON s.file_id=f.id LEFT JOIN papers p ON p.id=s.paper_id WHERE f.id=${fileId}`;
      if (metadata?.paper_id) {
        const user=await getCurrentProfile();
        if (!user) return new NextResponse('Sign in to view this submission',{status:401});
        const [allowed]=await sql`SELECT p.id FROM papers p WHERE p.id=${metadata.paper_id} AND
          (${user.role==='teacher'} AND p.teacher_id=${user.id} OR ${user.role==='student'} AND ${metadata.student_id}::uuid=${user.id}::uuid
            AND public.student_can_access_paper(p.id,${user.id}::uuid))`;
        if (!allowed) return new NextResponse('This PDF submission is private',{status:403});
      } else {
      const exams = await sql`SELECT e.id, e.teacher_id FROM papers e WHERE e.pdf_url LIKE ${prefix}
        OR e.part2_pdf_url LIKE ${prefix}
        OR EXISTS (SELECT 1 FROM questions q WHERE q.exam_id = e.id AND (
          q.image_url LIKE ${prefix} OR to_jsonb(q)->>'option_a_image_url' LIKE ${prefix} OR to_jsonb(q)->>'option_b_image_url' LIKE ${prefix}
          OR to_jsonb(q)->>'option_c_image_url' LIKE ${prefix} OR to_jsonb(q)->>'option_d_image_url' LIKE ${prefix} OR to_jsonb(q)->>'option_e_image_url' LIKE ${prefix}))`;
      if (exams.length || metadata?.is_private) {
        const user = await getCurrentProfile();
        if (!user) return new NextResponse('Sign in to view this exam file', { status: 401 });
        const ids = exams.map(exam => exam.id);
        const [allowed] = user.role === 'teacher'
          ? await sql`SELECT id FROM papers WHERE id = ANY(${ids}::uuid[]) AND teacher_id = ${user.id} LIMIT 1`
          : await sql`SELECT id FROM papers e WHERE id = ANY(${ids}::uuid[])
              AND public.student_can_access_paper(e.id, ${user.id}::uuid)
              AND ((e.part2_max>0 AND e.part2_pdf_url LIKE ${prefix} AND (
                now()>=coalesce(e.part2_start_time,'-infinity'::timestamptz) AND now()<coalesce(e.part2_end_time,'infinity'::timestamptz)
                OR EXISTS (SELECT 1 FROM paper_part2_submissions s WHERE s.paper_id=e.id AND s.student_id=${user.id})))
                OR (e.part1_max>0 AND (e.pdf_url LIKE ${prefix} OR EXISTS (SELECT 1 FROM questions q WHERE q.exam_id=e.id AND (q.image_url LIKE ${prefix}
                  OR to_jsonb(q)->>'option_a_image_url' LIKE ${prefix} OR to_jsonb(q)->>'option_b_image_url' LIKE ${prefix}
                  OR to_jsonb(q)->>'option_c_image_url' LIKE ${prefix} OR to_jsonb(q)->>'option_d_image_url' LIKE ${prefix} OR to_jsonb(q)->>'option_e_image_url' LIKE ${prefix})))
                  AND (e.delivery_mode='physical' AND now()>=coalesce(e.start_time,'-infinity'::timestamptz) AND now()<coalesce(e.end_time,'infinity'::timestamptz)
                    OR EXISTS (SELECT 1 FROM exam_attempts attempt WHERE attempt.exam_id=e.id AND attempt.student_id=${user.id})))) LIMIT 1`;
        if (!allowed) return new NextResponse('This exam is not available to your groups', { status: 403 });
      }
      }
    }

    // 1. First, attempt to retrieve directly from Neon PostgreSQL
    const neonFile = isUuid(fileId) ? await getFileFromNeon(fileId) : null;
    if (neonFile) {
      return new NextResponse(neonFile.buffer, {
        status: 200,
        headers: {
          'Content-Type': neonFile.mimeType,
          'Content-Length': neonFile.size.toString(),
          'Cache-Control': 'private, no-store',
          'Content-Disposition': neonFile.mimeType === 'application/pdf' ? 'inline' : 'inline',
        },
      });
    }

    // 2. Fallback: check if file exists on disk under public/uploads
    const relativePath = slug.join('/');
    const uploadsRoot = path.resolve(process.cwd(), 'public', 'uploads');
    const diskPath = path.resolve(uploadsRoot, relativePath);
    if (!diskPath.startsWith(uploadsRoot + path.sep)) return new NextResponse('File not found', { status: 404 });
    if (fs.existsSync(diskPath) && fs.statSync(diskPath).isFile()) {
      const buffer = fs.readFileSync(diskPath);
      const ext = path.extname(diskPath).toLowerCase();
      let mimeType = 'application/octet-stream';
      if (ext === '.png') mimeType = 'image/png';
      else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
      else if (ext === '.webp') mimeType = 'image/webp';
      else if (ext === '.gif') mimeType = 'image/gif';
      else if (ext === '.svg') mimeType = 'image/svg+xml';
      else if (ext === '.pdf') mimeType = 'application/pdf';

      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Length': buffer.length.toString(),
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return new NextResponse('File not found', { status: 404 });
  } catch (err: unknown) {
    console.error('Error serving file from Neon:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}

