import { Analytics } from '@vercel/analytics/next';
import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import { ConfigProvider } from '@/components/config';
import { FeedbackProvider } from '@/components/feedback';
import './globals.css';

// next/font serves the fonts from this app and reserves their space, so text doesn't jump when they load.
const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-body', display: 'swap' });
const grotesk = Space_Grotesk({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-head', display: 'swap' });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Kickstand: the SaaS starter', template: '%s · Kickstand' },
  description: 'Sign-in, workspaces with roles, Stripe billing, an audit log, API keys and an admin panel on NestJS and Next.js.',
  openGraph: {
    title: 'Kickstand: teams, roles and billing, done properly',
    description: 'A multi-tenant SaaS starter: workspaces, invitations, roles, Stripe billing, an audit log, API keys, webhooks and an admin panel.',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Kickstand' }],
    type: 'website',
  },
  twitter: { card: 'summary_large_image', images: ['/og.png'] },
};

export const viewport: Viewport = { themeColor: '#f6f5f1' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      {/* Browser extensions add attributes to <body> before React loads; that isn't a mismatch worth warning about. */}
      <body suppressHydrationWarning>
        <ConfigProvider>
          <FeedbackProvider>{children}</FeedbackProvider>
        </ConfigProvider>
        <Analytics />
      </body>
    </html>
  );
}
