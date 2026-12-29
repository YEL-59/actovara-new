import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

// A script policy needs per-request nonces and is left to a later hardening pass.
const securityHeaders = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];
/** Pages whose address carries a secret token. */
const TOKEN_PAGES = ['share', 'action-link', 'unsubscribe', 'reset-password', 'accept-invite'];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // This folder is the app root; the repository root has its own lockfile.
  outputFileTracingRoot: root,
  poweredByHeader: false,
  async redirects() {
    // Old document-types addresses. The screen lives at /settings/compliance-types.
    return [
      { source: '/settings/document-types', destination: '/settings/compliance-types', permanent: true },
      { source: '/document-types', destination: '/settings/compliance-types', permanent: true },
      { source: '/admin/document-types', destination: '/settings/compliance-types', permanent: true },
    ];
  },

  async rewrites() {
    // Health check on the public domain, forwarded to the API on the same server.
    return [{ source: '/api/health', destination: 'http://127.0.0.1:5000/api/health' }];
  },

  async headers() {
    // Staging: keep every page out of search indexes (set SITE_NOINDEX=true for staging builds only).
    const noindex = process.env.SITE_NOINDEX === 'true' ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] : [];
    return [
      { source: '/:path*', headers: [...securityHeaders, ...noindex] },
      // Listed after the general rule, so these values win.
      ...TOKEN_PAGES.map((page) => ({
        source: `/${page}/:token`,
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      })),
    ];
  },
  webpack(config, { webpack }) {
    const live = process.env.NEXT_PUBLIC_USE_MOCKS === 'false';
    // Kept apart, or a cached module swap from one kind of build leaks into the other.
    if (config.cache && typeof config.cache === 'object') config.cache.version = `${config.cache.version}|live=${live}`;
    if (!live) return config;

    // Live build: the demo fixtures are replaced, so no demo records or accounts reach the bundle.
    const swap = (pattern, file) =>
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(pattern, path.join(root, 'src/mocks/live', file)));
    swap(/[\\/]src[\\/]mocks[\\/]seed\.ts$/, 'seed.ts');
    swap(/[\\/]src[\\/]mocks[\\/]auth\.ts$/, 'auth.ts');
    swap(/[\\/]src[\\/]mocks[\\/]samples\.ts$/, 'samples.ts');
    if (process.env.NEXT_PUBLIC_ENABLE_UI_KIT !== 'true') swap(/[\\/]dev[\\/]ui[\\/]UiGallery\.tsx$/, 'UiGallery.tsx');
    return config;
  },
};

export default nextConfig;
