import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { AuthProvider } from '@/contexts/AuthContext';
import { SidebarProvider } from '@/contexts/SidebarContext';
import Navbar from '@/components/Navbar';

const inter = Inter({ subsets: ['latin'] });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: {
    default: 'CHEM WITH JAYAMAHA | Online Chemistry Exams',
    template: '%s | CHEM WITH JAYAMAHA',
  },
  description:
    'Prepare for chemistry exams with timed MCQ practice, instant grading, and progress tracking for students and teachers.',
  applicationName: 'CHEM WITH JAYAMAHA',
  openGraph: {
    type: 'website',
    locale: 'en',
    siteName: 'CHEM WITH JAYAMAHA',
    title: 'CHEM WITH JAYAMAHA | Online Chemistry Exams',
    description:
      'Prepare for chemistry exams with timed MCQ practice, instant grading, and progress tracking for students and teachers.',
  },
  twitter: {
    card: 'summary',
    title: 'CHEM WITH JAYAMAHA | Online Chemistry Exams',
    description:
      'Prepare for chemistry exams with timed MCQ practice, instant grading, and progress tracking for students and teachers.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <AuthProvider>
          <SidebarProvider>
            <main>{children}</main>
          </SidebarProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
