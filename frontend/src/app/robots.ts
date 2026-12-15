import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** Only the sign-in and password-reset request pages are for search engines. Everything else is private or carries a secret token. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/login', '/forgot-password'],
      disallow: [
        '/api/',
        '/dashboard',
        '/properties',
        '/certificates',
        '/actions',
        '/reports',
        '/settings',
        '/admin/',
        '/share/',
        '/action-link/',
        '/unsubscribe/',
        '/reset-password/',
        '/accept-invite/',
        '/dev/',
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
