import type { NextConfig } from 'next';

const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];
// Patient and staff pages must never be kept by a browser or proxy.
const privatePage = [{ key: 'Cache-Control', value: 'private, no-store, max-age=0' }];

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ['argon2', 'pg'],
  outputFileTracingIncludes: { '/**': ['./db/clinic/**', './db/platform/**'] },
  images: { formats: ['image/avif', 'image/webp'], minimumCacheTTL: 2_592_000 },
  async headers() {
    return [
      { source: '/:path*', headers: security },
      ...['/admin/:path*', '/clinic/:path*', '/verify', '/invite/:path*', '/track/:path*', '/print/:path*'].map((source) => ({ source, headers: privatePage })),
      ...['/invite/:path*', '/track/:path*'].map((source) => ({ source, headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] })),
      { source: '/img/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' }] },
    ];
  },
};
export default config;
