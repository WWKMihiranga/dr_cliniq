'use server';
import { z } from 'zod';
import { sectionOf } from '@/lib/guide/tours';
import { requireAdmin, requireClinic } from '@/server/auth/session';
import type { GuideScope } from '@/server/db/types';
import { markDone, markWelcomed } from '@/server/guide';

const portal = z.enum(['clinic', 'admin']);

/** The person asking, and which guide is theirs: the platform's, or their job in the clinic they are signed in to. */
async function whose(from: unknown): Promise<{ userId: string; scope: GuideScope }> {
  if (portal.parse(from) === 'admin') return { userId: (await requireAdmin()).userId, scope: 'ADMIN' };
  const user = await requireClinic();
  return { userId: user.userId, scope: user.role };
}

/** Pip's welcome was answered: shown it, or "Not now". It is not offered again; the tour stays in Guide. */
export async function guideWelcomed(from: 'clinic' | 'admin') {
  const { userId, scope } = await whose(from);
  await markWelcomed(userId, scope);
}

/** A tour section was taken to its last step. */
export async function guideDone(from: 'clinic' | 'admin', section: string) {
  const { userId, scope } = await whose(from);
  if (!sectionOf(scope, String(section))) return;
  await markDone(userId, scope, String(section));
}
