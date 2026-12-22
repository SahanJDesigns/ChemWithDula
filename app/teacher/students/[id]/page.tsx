'use client';

import Link from 'next/link';
import { ArrowLeft, ClipboardPenLine, Loader2 } from 'lucide-react';
import StudentProgress from '@/components/StudentProgress';
import { Button } from '@/components/ui/button';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';

export default function TeacherStudentProgressPage({ params }: { params: { id: string } }) {
  const { ready } = useDashboardAccess('teacher');
  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-wrap justify-between gap-3">
        <Button variant="ghost" size="sm" asChild><Link href="/teacher/students"><ArrowLeft className="mr-2 h-4 w-4" />Students</Link></Button>
        <Button size="sm" asChild><Link href={`/teacher/marks?student=${encodeURIComponent(params.id)}`}><ClipboardPenLine className="mr-2 h-4 w-4" />Add marks</Link></Button>
      </div>
      {ready ? <StudentProgress studentId={params.id} /> : <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading" />}
    </div>
  );
}
