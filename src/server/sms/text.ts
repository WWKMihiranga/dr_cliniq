/** Fills {{names}} in one pass, so text typed by staff is never expanded again. Straight characters keep the SMS short. */
export function fill(template: string, values: Record<string, string | undefined>): string {
  return template
    .replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export const SESSION_CANCELLED =
  '{{clinicName}}: Your appointment (Queue {{queueDisplay}}) on {{sessionDate}} is cancelled. Reason: {{reason}}. To book again, contact {{contact}}.';

export function shortReason(reason: string): string {
  const text = reason
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!,;:\s]+$/, '');
  return text.length > 120 ? `${text.slice(0, 117).trimEnd()}...` : text;
}
