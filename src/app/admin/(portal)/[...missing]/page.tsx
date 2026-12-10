import { notFound } from 'next/navigation';
import { requireAdmin } from '@/server/auth/session';

/** Any address in the portal that matches no page: shown inside the portal, after the usual sign-in check. */
export default async function Page() {
  await requireAdmin();
  notFound();
}
