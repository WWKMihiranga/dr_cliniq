CREATE TABLE platform.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 2),
  email TEXT NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE platform.admins (
  user_id UUID PRIMARY KEY REFERENCES platform.users(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE platform.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  schema_name TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PROVISIONING'
    CHECK (status IN ('PROVISIONING', 'ACTIVE', 'SUSPENDED', 'FAILED')),
  failure_reason TEXT,
  sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX tenants_status_idx ON platform.tenants (status);
CREATE TABLE platform.memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES platform.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('MANAGER', 'DOCTOR', 'CASHIER', 'RECEPTIONIST')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, user_id, role)
);
-- One active clinic role per person, enforced by the database.
CREATE UNIQUE INDEX memberships_one_active_uidx ON platform.memberships (user_id) WHERE active;
CREATE INDEX memberships_tenant_idx ON platform.memberships (tenant_id);
CREATE TABLE platform.registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  email TEXT NOT NULL CHECK (email = lower(btrim(email))),
  mobile TEXT NOT NULL,
  address TEXT NOT NULL,
  password_hash TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  tenant_id UUID UNIQUE REFERENCES platform.tenants(id),
  reviewed_by UUID REFERENCES platform.users(id),
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX registrations_status_idx ON platform.registrations (status, created_at DESC);
CREATE UNIQUE INDEX registrations_pending_email_uidx ON platform.registrations (email) WHERE status = 'PENDING';
CREATE TABLE platform.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES platform.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  context TEXT NOT NULL CHECK (context IN ('admin', 'clinic')),
  tenant_id UUID REFERENCES platform.tenants(id) ON DELETE CASCADE,
  mfa_state TEXT NOT NULL CHECK (mfa_state IN ('ENROLL', 'VERIFY', 'DONE')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((context = 'clinic') = (tenant_id IS NOT NULL))
);
CREATE INDEX sessions_user_idx ON platform.sessions (user_id);
CREATE TABLE platform.user_mfa (
  user_id UUID PRIMARY KEY REFERENCES platform.users(id) ON DELETE CASCADE,
  secret_sealed TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ,
  last_step BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE platform.user_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES platform.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  used_at TIMESTAMPTZ
);
CREATE TABLE platform.staff_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  tenant_id UUID NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('CASHIER', 'RECEPTIONIST', 'DOCTOR')),
  doctor_id UUID,
  email TEXT NOT NULL CHECK (email = lower(btrim(email))),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES platform.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((role = 'DOCTOR') = (doctor_id IS NOT NULL))
);
CREATE INDEX staff_invitations_tenant_idx ON platform.staff_invitations (tenant_id, created_at DESC);
CREATE TABLE platform.catalog_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('specialization', 'qualification', 'relationship')),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX catalog_items_name_uidx ON platform.catalog_items (kind, lower(name));
CREATE TABLE platform.audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id UUID,
  tenant_id UUID,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX audit_log_created_idx ON platform.audit_log (created_at DESC);
CREATE TABLE platform.rate_limits (
  key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  hits INTEGER NOT NULL
);
CREATE TABLE platform.tracking_tokens (
  token_hash TEXT PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  tenant_token_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);
INSERT INTO platform.catalog_items (kind, name)
SELECT 'specialization', unnest(ARRAY['General Practitioner','Family Medicine','Internal Medicine','Pediatrics','Obstetrics and Gynaecology','Cardiology','Dermatology','Orthopaedics','ENT','Ophthalmology','Psychiatry','Radiology','Anaesthesiology','Emergency Medicine','Dental Surgery','Ayurvedic Medicine'])
UNION ALL SELECT 'qualification', unnest(ARRAY['MBBS','MD','MS','MRCP','FRCS','DCH','DO','MDS','BDS','Diploma in Family Medicine','Board Certified Specialist','Consultant Physician'])
UNION ALL SELECT 'relationship', unnest(ARRAY['Father','Mother','Spouse','Son','Daughter','Brother','Sister','Guardian','Grandparent','Relative','Friend','Other']);
