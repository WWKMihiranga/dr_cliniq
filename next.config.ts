import type { NextConfig } from 'next';

const live = process.env.NODE_ENV === 'production';
// Nothing loads from anywhere else. Next writes small inline scripts, so those stay allowed.
const policy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${live ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${live ? '' : ' ws:'}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Content-Security-Policy', value: policy },
  // Browsers ignore this on plain http, so it is harmless on a developer's computer.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];
// Patient and staff pages must never be kept by a browser or proxy.
const privatePage = [{ key: 'Cache-Control', value: 'private, no-store, max-age=0' }];

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ['argon2', 'pg', 'nodemailer'],
  outputFileTracingIncludes: { '/**': ['./db/clinic/**', './db/platform/**'] },
  images: { formats: ['image/avif', 'image/webp'], minimumCacheTTL: 2_592_000 },
  async headers() {
    return [
      { source: '/:path*', headers: security },
      ...['/admin/:path*', '/clinic/:path*', '/verify', '/invite/:path*', '/reset/:path*', '/track/:path*', '/print/:path*'].map((source) => ({
        source,
        headers: privatePage,
      })),
      ...['/invite/:path*', '/reset/:path*', '/track/:path*'].map((source) => ({ source, headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] })),
      { source: '/img/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' }] },
    ];
  },
};
export default config;
