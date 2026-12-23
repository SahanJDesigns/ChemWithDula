'use client';

import { Loader2 } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import StudentProgress from '@/components/StudentProgress';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';

export default function StudentProgressPage() {
  const { profile, ready } = useDashboardAccess('student');
  return (
    <DashboardLayout role="student">
      <div className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8">
        {!ready ? <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading" /> : profile?.is_student ? <StudentProgress /> : (
          <div className="rounded-xl border bg-card p-8"><h1 className="text-xl font-semibold">Class progress is unavailable</h1><p className="mt-2 text-sm text-muted-foreground">Ask your teacher to enable the is_student label on your account.</p></div>
        )}
      </div>
    </DashboardLayout>
  );
}
