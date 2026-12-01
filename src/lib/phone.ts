/** +94771234567 to 077 123 4567 */
export function showPhone(value: string): string {
  const m = /^\+94(\d{2})(\d{3})(\d{4})$/.exec(value);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : value;
}

export const maskPhone = (value: string) => `••• ••• ${value.slice(-4)}`;

/** Digits to look for: what was typed, plus the same number written the other way (0 or 94 first). */
export function phoneDigits(q: string): string[] {
  const digits = q.replace(/\D/g, '');
  if (digits.length < 3) return [];
  if (digits.startsWith('0')) return [digits, `94${digits.slice(1)}`];
  if (digits.startsWith('94')) return [digits, `0${digits.slice(2)}`];
  return [digits];
}
