import type { MetadataRoute } from 'next';
import { PUBLIC_PAGES, SITE_URL } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((path) => ({
    url: path === '/' ? SITE_URL : `${SITE_URL}${path}`,
    changeFrequency: path === '/' || path === '/demo' ? 'monthly' : 'yearly',
    priority: path === '/' ? 1 : path === '/demo' ? 0.8 : 0.3,
  }));
}
