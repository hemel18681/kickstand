import { Analytics } from '@vercel/analytics/next';
import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import { ConfigProvider } from '@/components/config';
import { FeedbackProvider } from '@/components/feedback';
import { DESCRIPTION, SEO_TITLE, SITE_NAME, SITE_URL, jsonLd } from '@/lib/seo';
import './globals.css';

// next/font serves the fonts from this app and reserves their space, so text doesn't jump when they load.
const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-body', display: 'swap' });
const grotesk = Space_Grotesk({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-head', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SEO_TITLE, template: '%s · Kickstand' },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: 'Asif Uddin Ahmed Hemel', url: 'https://hemel18681.netlify.app' }],
  keywords: ['SaaS starter', 'SaaS boilerplate', 'multi-tenant', 'NestJS', 'Next.js', 'Stripe billing', 'role-based access', 'audit log'],
  // './' gives every page its own address as the canonical one.
  alternates: { canonical: './' },
  robots: { index: true, follow: true },
  openGraph: {
    url: './',
    siteName: SITE_NAME,
    locale: 'en_US',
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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd()) }} />
        <ConfigProvider>
          <FeedbackProvider>{children}</FeedbackProvider>
        </ConfigProvider>
        <Analytics />
      </body>
    </html>
  );
}
