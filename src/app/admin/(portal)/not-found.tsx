import type { Metadata } from 'next';
import { Lost } from '@/components/ui/lost';

export const metadata: Metadata = { title: 'Not found' };

export default function NotFound() {
  return <Lost home="/admin/clinics" guide="/admin/guide" />;
}
