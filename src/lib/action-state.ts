import type { FieldErrors } from './validation';

export type ActionState = {
  ok?: boolean;
  message?: string;
  errors?: FieldErrors;
  values?: Record<string, string>;
  link?: string;
  codes?: string[];
};

/** What the person typed, minus passwords, so a failed form does not empty itself. */
export function typed(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of form) if (typeof value === 'string' && key !== 'password' && !key.startsWith('$')) out[key] = value;
  return out;
}
