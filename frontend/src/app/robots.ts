import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** Only the sign-in and password-reset request pages are for search engines. Everything else is private or carries a secret token. */
export default function robots(): MetadataRoute.Robots {
  // Staging builds (SITE_NOINDEX=true): no crawler may index any page.
  if (process.env.SITE_NOINDEX === 'true') {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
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
