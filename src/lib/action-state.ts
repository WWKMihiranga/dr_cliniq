import type { FieldErrors } from './validation';

export type ActionState = {
  ok?: boolean;
  message?: string;
  errors?: FieldErrors;
  values?: Record<string, string>;
  link?: string;
  codes?: string[];
  /** A password change is waiting for a code from here. */
  codeFrom?: 'app' | 'email';
  matches?: { id: string; name: string; number: string; phone: string | null; strong: boolean; closed: boolean }[];
};

/** What the person typed, minus passwords, so a failed form does not empty itself. */
export function typed(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of form)
    if (typeof value === 'string' && key !== 'password' && !key.startsWith('$')) out[key] = key in out ? `${out[key]},${value}` : value;
  return out;
}
