import type { ClinicRole } from './roles';

export const REPORTS = {
  money: 'Money taken',
  bills: 'Bills',
  bookings: 'Bookings',
  patients: 'Patients',
  doctors: 'Doctors',
  income: 'Income by doctor',
  sessions: 'Income by session',
} as const;
export type ReportKind = keyof typeof REPORTS;
export const isReport = (v: string | undefined): v is ReportKind => v !== undefined && Object.hasOwn(REPORTS, v);
/** Cashiers see money taken and bills. Everything about doctors, bookings and patients is for managers. */
export const reportsFor = (role: ClinicRole): ReportKind[] =>
  role === 'MANAGER' ? (Object.keys(REPORTS) as ReportKind[]) : role === 'CASHIER' ? ['money', 'bills'] : [];

export type Column = { key: string; label: string; as?: 'money' | 'number' | 'percent' | 'day' };
export type Cell = string | number | null;
export type Report = {
  kind: ReportKind;
  from: string;
  to: string;
  columns: Column[];
  rows: Record<string, Cell>[];
  summary: { label: string; value: string; as?: 'money' }[];
  note?: string;
  cut: boolean;
};

/** Spreadsheets run text that starts like a formula. A leading quote stops that. */
export function csvCell(value: Cell): string {
  const text = value === null ? '' : String(value);
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
export const csvOf = (r: Pick<Report, 'columns' | 'rows'>) =>
  `﻿${[r.columns.map((c) => csvCell(c.label)), ...r.rows.map((row) => r.columns.map((c) => csvCell(row[c.key] ?? null)))].map((l) => l.join(',')).join('\r\n')}\r\n`;
