/**
 * Everything the privacy notice and terms need from the company. Empty values show as "to be added".
 * When the words of either page change, change `version`. Set `reviewed` only after a lawyer has approved both.
 */
export const legal = {
  version: '2026-12-01',
  reviewed: false,
  email: '',
  phone: '',
  address: '',
  registrationNo: '',
  /** The country where the live database and backups are kept. */
  dataKeptIn: '',
  /** Companies that help run the live service, with what they do. */
  helpers: [] as { name: string; does: string; country: string }[],
} as const;

/** The pages are complete enough for a live site. */
export const legalReady = () => legal.reviewed && Boolean(legal.email && legal.address && legal.dataKeptIn && legal.helpers.length);
