'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSidebar } from '@/contexts/SidebarContext';
import { BookOpen, LayoutGrid, LogOut, X, Users, UserRound, TrendingUp, ClipboardPenLine } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';
import Navbar from './Navbar';

interface NavItem {
  label: string;
  href?: string;
  icon: React.ReactNode;
  badge?: number;
  children?: NavSubItem[];
  childrenAlwaysVisible?: boolean;
}

interface NavSubItem {
  label: string;
  href: string;
  view?: string;
}

interface DashboardLayoutProps {
  children: React.ReactNode;
  role: 'teacher' | 'student';
}

export default function DashboardLayout({ children, role }: DashboardLayoutProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, profile, signOut } = useAuth();
  const router = useRouter();
  const { sidebarOpen, setSidebarOpen } = useSidebar();

  const handleSignOut = async () => {
    setSidebarOpen(false);
    await signOut();
    router.push('/');
  };

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const handler = (e: MediaQueryListEvent) => {
      if (e.matches) setSidebarOpen(false);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [setSidebarOpen]);

  const handleNavClick = () => {
    if (window.innerWidth < 768) setSidebarOpen(false);
  };

  const navItems: NavItem[] =
    role === 'teacher'
      ? [
          {
            label: 'Online Exams',
            icon: <LayoutGrid className="h-4 w-4" />,
            childrenAlwaysVisible: true,
            children: [
              { label: 'Exams', href: '/teacher/dashboard' },
              { label: 'Results', href: '/teacher/results' },
            ],
          },
          { label: 'Create',  href: '/teacher/exams/new', icon: <BookOpen className="h-4 w-4" /> },
          { label: 'Students', href: '/teacher/students', icon: <Users className="h-4 w-4" /> },
          { label: 'Marks', href: '/teacher/marks', icon: <ClipboardPenLine className="h-4 w-4" /> },
        ]
      : [
          {
            label: 'Online Exams',
            icon: <BookOpen className="h-4 w-4" />,
            childrenAlwaysVisible: true,
            children: [
              { label: 'Exams', href: '/student/dashboard' },
              { label: 'Results', href: '/student/results' },
            ],
          },
          ...(profile?.is_student ? [{
            label: 'Class Progress',
            href: '/student/progress?view=overall',
            icon: <TrendingUp className="h-4 w-4" />,
            children: [
              { label: 'Overall', href: '/student/progress?view=overall', view: 'overall' },
              { label: 'Part I', href: '/student/progress?view=part1', view: 'part1' },
              { label: 'Part II', href: '/student/progress?view=part2', view: 'part2' },
              { label: 'Top Performers', href: '/student/progress?view=top-performers', view: 'top-performers' },
            ],
          }] : []),
          { label: 'Profile', href: '/student/profile', icon: <UserRound className="h-4 w-4" /> },
        ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-muted/40 print:h-auto print:overflow-visible print:bg-white">
      <Navbar />

      <div className="relative flex flex-1 overflow-hidden print:h-auto print:overflow-visible print:block">
        {/* Backdrop — mobile only */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 top-16 z-30 bg-black/40 md:hidden print:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`
            flex flex-col border-r border-border bg-card
            transition-transform duration-300 ease-in-out
            fixed top-16 bottom-0 left-0 z-40 w-64
            md:static md:top-0 md:h-full md:w-64 md:translate-x-0 md:flex md:shrink-0
            print:hidden
            ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
          `}
        >
          <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-4">
            <div className="flex items-center justify-between px-2 pb-4 mb-2 border-b border-border md:hidden">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Navigation</span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                aria-label="Close sidebar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {navItems.map((item) => {
              const itemPath = item.href?.split('?')[0];
              const childPathIsActive = (href: string) => {
                const childPath = href.split('?')[0];
                return pathname === childPath || pathname.startsWith(childPath + '/');
              };
              const isActive = itemPath
                ? pathname === itemPath || pathname.startsWith(itemPath + '/')
                : item.children?.some(child => childPathIsActive(child.href)) || false;
              const selectedView = searchParams.get('view') || 'overall';
              const showChildren = Boolean(item.children && (
                item.childrenAlwaysVisible || (itemPath && pathname === itemPath)
              ));
              const itemClassName = `flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-primary/10 text-primary shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`;
              const itemLabel = (
                <>
                  <div className="flex items-center gap-3">
                    <span className={`flex h-5 w-5 items-center justify-center ${isActive ? 'text-primary' : 'text-muted-foreground'}`}>
                      {item.icon}
                    </span>
                    {item.label}
                  </div>
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary">
                      {item.badge}
                    </span>
                  )}
                </>
              );
              return (
                <div key={item.href || item.label}>
                  {item.href ? (
                    <Link href={item.href} onClick={handleNavClick} aria-current={isActive ? 'page' : undefined} className={itemClassName}>
                      {itemLabel}
                    </Link>
                  ) : (
                    <div aria-current={isActive ? 'page' : undefined} className={itemClassName}>
                      {itemLabel}
                    </div>
                  )}
                  {showChildren && item.children && (
                    <div className="ml-5 mt-1 space-y-0.5 border-l border-border pl-3">
                      {item.children.map((child) => {
                        const childActive = child.view
                          ? pathname === '/student/progress' && selectedView === child.view
                          : childPathIsActive(child.href);
                        return (
                          <Link
                            key={child.view || child.href}
                            href={child.href}
                            onClick={handleNavClick}
                            aria-current={childActive ? 'page' : undefined}
                            className={`block rounded-md px-3 py-2 text-sm transition-colors ${
                              childActive
                                ? 'bg-primary/10 font-medium text-primary'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            }`}
                          >
                            {child.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleSignOut}
              className="mt-4 w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground flex items-center"
            >
              <LogOut className="h-4 w-4 mr-3" />
              Sign out
            </button>
          </nav>
        </aside>

        {/* Main content */}
        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto print:h-auto print:overflow-visible print:block">
          {children}
        </main>
      </div>
    </div>
  );
}
