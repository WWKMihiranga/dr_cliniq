import type { Metadata, Viewport } from 'next';
import { Figtree } from 'next/font/google';
import { SplashScript } from '@/components/landing/splash';
import { ThemeProvider } from '@/components/theme';
import { brand } from '@/config/brand';
import './globals.css';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

export const metadata: Metadata = {
  title: { default: `${brand.name}: ${brand.tagline}`, template: `%s | ${brand.name}` },
  description: 'Bookings, live queue, consultation and billing for clinics and dispensaries.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={figtree.variable} suppressHydrationWarning>
      <head>
        <SplashScript />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
