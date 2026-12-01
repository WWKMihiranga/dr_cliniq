import { randomInt } from 'node:crypto';

const CLINIC_SCHEMA = /^clinic_[a-z0-9]+(?:_[a-z0-9]+)*_[0-9]{6}$/;

export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'clinic';
}

/** Postgres identifiers are limited to 63 characters. */
export function newClinicSchemaName(clinicName: string, suffix = String(randomInt(100000, 1000000))): string {
  return assertClinicSchema(`clinic_${slugify(clinicName).slice(0, 49).replace(/_+$/, '')}_${suffix}`);
}

export function assertClinicSchema(name: string): string {
  if (name.length > 63 || !CLINIC_SCHEMA.test(name)) throw new Error('Unsafe clinic schema name');
  return name;
}

export function quoteClinicSchema(name: string): string {
  return `"${assertClinicSchema(name)}"`;
}
