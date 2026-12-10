import { ImageResponse } from 'next/og';
import { MARK_PATH } from '@/components/logo';

// The picture a phone shows when the site is added to the home screen. Made once at build time.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  // Square and edge to edge: the phone rounds the corners itself.
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0b6a8f' }}>
      <svg width="128" height="128" viewBox="4 4 32 32" aria-hidden="true">
        <path d={MARK_PATH} fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>,
    size,
  );
}
