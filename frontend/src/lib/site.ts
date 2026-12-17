/** Public address of the web app. Set NEXT_PUBLIC_SITE_URL per environment; defaults to the production https address. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.actovara.com').replace(/\/+$/, '');
