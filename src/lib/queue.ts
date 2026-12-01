import type { QueueState, SessionStatus } from '@/server/db/clinic-types';

const NEXT: Record<QueueState, QueueState[]> = {
  RESERVED: ['WAITING'],
  WAITING: ['CALLED', 'HELD', 'SKIPPED'],
  CALLED: ['CALLED', 'IN_SERVICE', 'HELD', 'SKIPPED'],
  IN_SERVICE: ['COMPLETED'],
  HELD: ['WAITING'],
  SKIPPED: ['WAITING'],
  COMPLETED: [],
  NO_SHOW: [],
  INVALIDATED: [],
};
export const canGo = (from: QueueState, to: QueueState) => NEXT[from].includes(to);

export const SESSION_MOVES: Record<'open' | 'pause' | 'delay' | 'close', { from: SessionStatus[]; to: SessionStatus }> = {
  open: { from: ['SCHEDULED', 'PAUSED', 'DELAYED'], to: 'OPEN' },
  pause: { from: ['OPEN'], to: 'PAUSED' },
  delay: { from: ['SCHEDULED', 'OPEN', 'PAUSED', 'DELAYED'], to: 'DELAYED' },
  close: { from: ['OPEN', 'PAUSED', 'DELAYED'], to: 'CLOSED' },
};

/** A range, because visits vary. Null when a guess would mislead. */
export function waitRange(v: { status: SessionStatus; ahead: number; minutesEach: number; busy: boolean }): [number, number] | null {
  if (v.status !== 'OPEN' || v.minutesEach <= 0) return null;
  const mid = (v.ahead + (v.busy ? 1 : 0)) * v.minutesEach;
  if (mid === 0) return [0, Math.max(5, Math.round(v.minutesEach / 2))];
  const low = Math.round(mid * 0.8);
  return [low, Math.max(low + 5, Math.round(mid * 1.25))];
}
