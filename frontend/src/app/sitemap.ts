import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** Public pages only. Token pages and signed-in pages are deliberately left out. */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date('2026-12-15');
  return ['/login', '/forgot-password'].map((path) => ({ url: `${SITE_URL}${path}`, lastModified }));
}
