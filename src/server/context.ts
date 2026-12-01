import type { ClinicUser } from './auth/session';

/** What a clinic operation needs to know. A signed-in user has it; background work builds it. */
export type ClinicContext = Pick<ClinicUser, 'tenantId' | 'schema' | 'clinicName'> & { userId: string | null };
