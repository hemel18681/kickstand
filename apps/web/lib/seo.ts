/** What search engines and link previews are told about the demo. */

/**
 * The one public address. On the demo NEXT_PUBLIC_SITE_URL is kickstand-demo.vercel.app;
 * Vercel's other aliases would split search ranking, so they are not used.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const SITE_NAME = 'Kickstand';
export const SEO_TITLE = 'Kickstand: a multi-tenant SaaS starter on NestJS and Next.js';
export const DESCRIPTION =
  'Kickstand is an open-source SaaS starter: sign-in, workspaces with roles and invitations, Stripe billing, an audit log, API keys, webhooks and an admin panel, on NestJS and Next.js. Try the live demo with one click.';
export const REPO_URL = 'https://github.com/hemel18681/kickstand';
export const AUTHOR = { name: 'Asif Uddin Ahmed Hemel', url: 'https://hemel18681.netlify.app', github: 'https://github.com/hemel18681' };

/** Public pages listed in the sitemap. The app, admin panel and sign-in flows stay out of search. */
export const PUBLIC_PAGES = ['/', '/demo', '/privacy', '/terms'];

/** Structured data: the site, the starter and who built it. */
export function jsonLd() {
  const author = { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url, sameAs: [AUTHOR.github] };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: SITE_URL, name: SITE_NAME, description: DESCRIPTION, inLanguage: 'en' },
      {
        '@type': 'WebApplication',
        '@id': `${SITE_URL}/#app`,
        name: SITE_NAME,
        url: SITE_URL,
        description: DESCRIPTION,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        author,
        sameAs: [REPO_URL],
      },
      {
        '@type': 'SoftwareSourceCode',
        name: `${SITE_NAME} source code`,
        codeRepository: REPO_URL,
        programmingLanguage: ['TypeScript', 'NestJS', 'Next.js'],
        runtimePlatform: 'Node.js',
        license: 'https://opensource.org/licenses/MIT',
        author,
      },
    ],
  };
}
