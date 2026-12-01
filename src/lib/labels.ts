import type { BookingSource, BookingStatus, CredentialStatus, QueueState, SessionStatus, Sex } from '@/server/db/clinic-types';

type Tone = 'good' | 'wait' | 'bad' | 'off';
export const SESSION: Record<SessionStatus, [Tone, string]> = {
  SCHEDULED: ['off', 'Not started'],
  OPEN: ['good', 'Open'],
  PAUSED: ['wait', 'Paused'],
  DELAYED: ['wait', 'Delayed'],
  CLOSED: ['off', 'Finished'],
  CANCELLED: ['bad', 'Cancelled'],
};
export const BOOKING: Record<BookingStatus, [Tone, string]> = { CONFIRMED: ['good', 'Booked'], CANCELLED: ['bad', 'Cancelled'], RESCHEDULED: ['off', 'Moved'] };
export const QUEUE: Record<QueueState, [Tone, string]> = {
  RESERVED: ['good', 'Booked'],
  WAITING: ['wait', 'Waiting'],
  CALLED: ['wait', 'Called'],
  IN_SERVICE: ['wait', 'With doctor'],
  COMPLETED: ['off', 'Seen'],
  HELD: ['wait', 'On hold'],
  SKIPPED: ['wait', 'Skipped'],
  NO_SHOW: ['bad', 'Did not come'],
  INVALIDATED: ['off', 'Not needed'],
};
/** A live booking shows where the patient is; otherwise why it ended. */
export const bookingStatus = (b: { status: BookingStatus; state: QueueState | null }) =>
  b.status === 'CONFIRMED' && b.state ? QUEUE[b.state] : BOOKING[b.status];
export const SOURCE: Record<BookingSource, string> = { PHONE: 'Phone call', WALK_IN: 'Walked in' };
export const SEX: Record<Sex, string> = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other', UNKNOWN: 'Not known' };
export const CREDENTIAL: Record<CredentialStatus, [Tone, string]> = {
  PENDING_REVIEW: ['wait', 'Papers not checked'],
  VERIFIED: ['good', 'Papers checked'],
  SUSPENDED: ['bad', 'Suspended'],
};
