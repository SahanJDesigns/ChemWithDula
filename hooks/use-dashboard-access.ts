'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

export function useDashboardAccess(role: 'teacher' | 'student') {
  const auth = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (auth.loading) return;
    if (!auth.user || !auth.profile) router.replace('/');
    else if (auth.profile.role !== role) router.replace(`/${auth.profile.role}/dashboard`);
  }, [auth.loading, auth.user, auth.profile, role, router]);
  return { ...auth, ready: !auth.loading && !!auth.user && auth.profile?.role === role };
}
