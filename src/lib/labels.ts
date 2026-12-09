import type {
  BookingSource,
  BookingStatus,
  CredentialStatus,
  HistoryKind,
  PayMethod,
  QueueState,
  ServiceKind,
  SessionStatus,
  Settlement,
  Severity,
  Sex,
  SmsEvent,
  TaxKind,
} from '@/server/db/clinic-types';
import type { SmsStatus } from '@/server/db/types';

type Tone = 'good' | 'wait' | 'bad' | 'off';
export const SESSION: Record<SessionStatus, [Tone, string]> = {
  SCHEDULED: ['off', 'Not started'],
  OPEN: ['good', 'Open'],
  PAUSED: ['wait', 'Paused'],
  DELAYED: ['wait', 'Delayed'],
  CLOSED: ['bad', 'Finished'],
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

export const SMS_EVENT: Record<SmsEvent, string> = {
  BOOKING_CONFIRMATION: 'Booking confirmed',
  CANCELLATION: 'Booking cancelled',
  RESCHEDULE: 'Booking moved',
  APPROACHING_TURN: 'Turn is near',
  SESSION_DELAY: 'Doctor is late',
};
export const SMS_STATUS: Record<SmsStatus, [Tone, string]> = {
  PENDING: ['wait', 'Waiting to send'],
  SUBMITTED: ['good', 'Sent'],
  DELIVERED: ['good', 'Delivered'],
  FAILED: ['bad', 'Not sent'],
  UNCERTAIN: ['wait', 'Not sure'],
  SKIPPED: ['off', 'Not sent'],
  CANCELLED: ['off', 'Not needed'],
};
export const SMS_WHY: Record<string, string> = {
  NO_MOBILE: 'No mobile number',
  PLATFORM_OFF: 'SMS is off for the whole platform',
  NOT_SET_UP: 'The SMS account is not set up',
  CLINIC_OFF: 'SMS is not switched on for this clinic',
  MODE_CHANGED: 'SMS was switched between practice and live',
  BOOKING_CHANGED: 'The booking changed first',
  NOT_NEEDED: 'No longer needed',
  INTERRUPTED: 'Sending was interrupted',
  INVALID_NUMBER: 'The number was refused',
  UNAVAILABLE: 'The SMS company is not answering',
  SERVICE_DOWN: 'The SMS company is not answering',
  REFUSED: 'The SMS company refused it',
  NO_ACCOUNT: 'The SMS account is not set up',
  TIMEOUT: 'No answer, so it may or may not have arrived',
  NETWORK: 'Could not connect',
  UNREADABLE: 'The message could not be read',
};
export const smsStatus = (m: { status: SmsStatus; provider_name: string | null }): [Tone, string] =>
  m.provider_name === 'practice' && m.status === 'SUBMITTED' ? ['off', 'Practice only'] : SMS_STATUS[m.status];

export const SEVERITY: Record<Severity, string> = { MILD: 'Mild', MODERATE: 'Moderate', SEVERE: 'Severe', UNKNOWN: 'Not known' };
export const HISTORY: Record<HistoryKind, string> = {
  CONDITION: 'Illness',
  PROCEDURE: 'Operation',
  LONG_TERM_TREATMENT: 'Long-term treatment',
  BACKGROUND: 'Other',
};

export const METHOD: Record<PayMethod, string> = { CASH: 'Cash', CARD_EXTERNAL: 'Card', BANK_TRANSFER: 'Bank transfer' };
export const SETTLEMENT: Record<Settlement, [Tone, string]> = {
  DRAFT: ['off', 'Draft'],
  VOIDED: ['bad', 'Cancelled'],
  UNPAID: ['wait', 'Not paid'],
  PART: ['wait', 'Part paid'],
  PAID: ['good', 'Paid'],
  CREDITED: ['off', 'Credited'],
  EXCESS: ['bad', 'Give money back'],
};
export const SERVICE_KIND: Record<ServiceKind, string> = { FEE: 'Fees', MEDICINE: 'Medicines', PROCEDURE: 'Procedures', LAB: 'Tests', OTHER: 'Other' };
export const TAX_KIND: Record<TaxKind, string> = { UNCLASSIFIED: 'Not decided', TAXABLE: 'VAT is added', EXEMPT: 'No VAT' };
