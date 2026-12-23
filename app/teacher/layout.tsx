import type { Metadata } from 'next';
import DashboardLayout from '@/components/DashboardLayout';

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardLayout role="teacher">
      {children}
    </DashboardLayout>
  );
}
