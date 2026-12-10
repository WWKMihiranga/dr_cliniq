import type { ColumnType, Generated } from 'kysely';
import type { ClinicRole } from '@/lib/roles';

type Created = ColumnType<Date, never, never>;
type Stamp = ColumnType<Date, Date | string | undefined, Date | string>;
type NullableStamp = ColumnType<Date | null, Date | null | undefined, Date | null>;

export type TenantStatus = 'PROVISIONING' | 'ACTIVE' | 'SUSPENDED' | 'FAILED';
export type RegistrationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type CatalogKind = 'specialization' | 'qualification' | 'relationship';
export type MfaState = 'ENROLL' | 'VERIFY' | 'DONE';
/** Whose guide: the platform admin, or one job in a clinic. */
export type GuideScope = 'ADMIN' | ClinicRole;

export type BackupStatus = 'WAITING' | 'RUNNING' | 'READY' | 'FAILED' | 'REMOVED';
export type SmsMode = 'OFF' | 'PRACTICE' | 'LIVE';
export type SmsVendor = 'SMSLENZ' | 'TEXTLK';
export type SmsStatus = 'PENDING' | 'SUBMITTED' | 'DELIVERED' | 'FAILED' | 'UNCERTAIN' | 'SKIPPED' | 'CANCELLED';

export interface Platform {
  users: {
    id: Generated<string>;
    name: string;
    email: string;
    password_hash: string;
    active: Generated<boolean>;
    terms_version: ColumnType<string | null, string | null | undefined, string | null>;
    terms_accepted_at: NullableStamp;
    created_at: Created;
    updated_at: Stamp;
  };
  admins: { user_id: string; active: Generated<boolean>; created_at: Created };
  tenants: {
    id: Generated<string>;
    clinic_name: string;
    slug: string;
    schema_name: string;
    status: Generated<TenantStatus>;
    failure_reason: string | null;
    sms_enabled: Generated<boolean>;
    created_at: Created;
    updated_at: Stamp;
  };
  memberships: { id: Generated<string>; tenant_id: string; user_id: string; role: ClinicRole; active: Generated<boolean>; created_at: Created };
  registrations: {
    id: Generated<string>;
    clinic_name: string;
    owner_name: string;
    email: string;
    mobile: string;
    address: string;
    password_hash: string | null;
    status: Generated<RegistrationStatus>;
    tenant_id: string | null;
    reviewed_by: string | null;
    reviewed_at: NullableStamp;
    rejection_reason: string | null;
    terms_version: ColumnType<string | null, string | null | undefined, string | null>;
    created_at: Created;
  };
  sessions: {
    id: Generated<string>;
    user_id: string;
    token_hash: string;
    context: 'admin' | 'clinic';
    tenant_id: string | null;
    mfa_state: MfaState;
    expires_at: Date;
    revoked_at: NullableStamp;
    created_at: Created;
    last_seen_at: ColumnType<Date, never, Date>;
  };
  user_mfa: {
    user_id: string;
    secret_sealed: string;
    confirmed_at: NullableStamp;
    last_step: ColumnType<string, number | string | undefined, number | string>;
    created_at: Created;
  };
  user_recovery_codes: { id: Generated<string>; user_id: string; code_hash: string; used_at: NullableStamp };
  staff_invitations: {
    id: Generated<string>;
    token_hash: string;
    tenant_id: string;
    role: 'CASHIER' | 'RECEPTIONIST' | 'DOCTOR';
    doctor_id: string | null;
    email: string;
    expires_at: Date;
    accepted_at: NullableStamp;
    revoked_at: NullableStamp;
    created_by: string;
    created_at: Created;
  };
  catalog_items: { id: Generated<string>; kind: CatalogKind; name: string; active: Generated<boolean>; created_at: Created };
  audit_log: {
    id: Generated<string>;
    actor_id: string | null;
    tenant_id: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata: ColumnType<unknown, string | undefined, string>;
    created_at: Created;
  };
  rate_limits: { key: string; window_start: Date; hits: number };
  tracking_tokens: { token_hash: string; tenant_id: string; tenant_token_id: string; expires_at: Date; revoked_at: NullableStamp };
  sms_gateway: {
    id: boolean;
    mode: SmsMode;
    provider: SmsVendor;
    base_url: string;
    user_id: string;
    sender_id: string;
    api_key_sealed: string | null;
    timeout_seconds: number;
    unit_cost: ColumnType<string, string | number, string | number>;
    updated_at: Stamp;
    updated_by: string | null;
  };
  sms_jobs: {
    id: Generated<string>;
    tenant_id: string;
    outbox_id: string;
    status: Generated<SmsStatus>;
    practice: Generated<boolean>;
    next_attempt_at: Stamp;
    claimed_until: NullableStamp;
    claimed_by: ColumnType<string | null, string | null | undefined, string | null>;
    created_at: Created;
    updated_at: Stamp;
  };
  workers: { name: string; seen_at: Stamp };
  release_marks: { name: string; since: Created };
  backups: {
    id: Generated<string>;
    kind: 'MANUAL' | 'DAILY';
    day: ColumnType<string | null, string | null | undefined, string | null>;
    status: Generated<BackupStatus>;
    note: ColumnType<string | null, string | null | undefined, string | null>;
    requested_by: ColumnType<string | null, string | null | undefined, string | null>;
    attempts: Generated<number>;
    next_attempt_at: Stamp;
    started_at: NullableStamp;
    finished_at: NullableStamp;
    file_name: ColumnType<string | null, string | null | undefined, string | null>;
    size_bytes: ColumnType<string | null, number | null | undefined, number | null>;
    sha256: ColumnType<string | null, string | null | undefined, string | null>;
    clinics: ColumnType<number | null, number | null | undefined, number | null>;
    rows_count: ColumnType<string | null, number | null | undefined, number | null>;
    problem: ColumnType<string | null, string | null | undefined, string | null>;
    downloaded_at: NullableStamp;
    created_at: Created;
  };
  password_resets: {
    token_hash: string;
    user_id: string;
    expires_at: Date;
    used_at: NullableStamp;
    created_by: ColumnType<string | null, string | null | undefined, string | null>;
    created_at: Created;
  };
  password_codes: {
    user_id: string;
    code_hash: string;
    tries: ColumnType<number, number | undefined, number>;
    expires_at: Date;
    created_at: Created;
  };
  guide_progress: {
    user_id: string;
    scope: GuideScope;
    welcomed_at: NullableStamp;
    done: ColumnType<string[], string[] | undefined, string[]>;
    updated_at: Stamp;
  };
}
