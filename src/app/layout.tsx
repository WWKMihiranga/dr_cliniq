import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans } from 'next/font/google';
import { SplashScript } from '@/components/landing/splash-script';
import { ThemeProvider } from '@/components/theme';
import { SelectMenu } from '@/components/ui/select-menu';
import { brand } from '@/config/brand';
import './globals.css';

// Clear letters and figures: I, l and 1, or 0 and O, never look alike on a patient number, a dose or a price.
const plex = IBM_Plex_Sans({ subsets: ['latin', 'latin-ext'], variable: '--font-plex', display: 'swap' });

export const metadata: Metadata = {
  title: { default: `${brand.name}: ${brand.tagline}`, template: `%s | ${brand.name}` },
  description: 'Bookings, live queue, consultation and billing for clinics and dispensaries.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={plex.variable} suppressHydrationWarning>
      <head>
        <SplashScript />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>{children}</ThemeProvider>
        <SelectMenu />
      </body>
    </html>
  );
}
