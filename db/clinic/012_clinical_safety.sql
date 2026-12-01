-- One draft and one signed prescription per visit. A signed one stays valid until its replacement is signed.
CREATE UNIQUE INDEX IF NOT EXISTS prescriptions_one_draft_uidx ON __SCHEMA__.prescriptions (encounter_id) WHERE status = 'DRAFT';
CREATE UNIQUE INDEX IF NOT EXISTS prescriptions_one_signed_uidx ON __SCHEMA__.prescriptions (encounter_id) WHERE status = 'SIGNED';
CREATE INDEX IF NOT EXISTS clinical_encounters_patient_idx ON __SCHEMA__.clinical_encounters (patient_id);
CREATE INDEX IF NOT EXISTS patient_allergies_patient_idx ON __SCHEMA__.patient_allergies (patient_id);
CREATE INDEX IF NOT EXISTS prescription_items_rx_idx ON __SCHEMA__.prescription_items (prescription_id, sort_order);

-- Signed medical records cannot be altered or removed, whatever the program does.
CREATE OR REPLACE FUNCTION __SCHEMA__.keep_signed_encounter() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Signed notes cannot be changed' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS keep_signed ON __SCHEMA__.clinical_encounters;
CREATE TRIGGER keep_signed BEFORE UPDATE OR DELETE ON __SCHEMA__.clinical_encounters
  FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.keep_signed_encounter();

CREATE OR REPLACE FUNCTION __SCHEMA__.keep_signed_prescription() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'DRAFT' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'SIGNED' AND NEW.status IN ('VOIDED', 'SUPERSEDED')
     AND (NEW.id, NEW.encounter_id, NEW.patient_id, NEW.doctor_id, NEW.clinical_instructions, NEW.signed_by, NEW.signed_at, NEW.supersedes_id)
         IS NOT DISTINCT FROM
         (OLD.id, OLD.encounter_id, OLD.patient_id, OLD.doctor_id, OLD.clinical_instructions, OLD.signed_by, OLD.signed_at, OLD.supersedes_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Signed prescriptions cannot be changed' USING ERRCODE = 'P0001';
END $$;
DROP TRIGGER IF EXISTS keep_signed ON __SCHEMA__.prescriptions;
CREATE TRIGGER keep_signed BEFORE UPDATE OR DELETE ON __SCHEMA__.prescriptions
  FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.keep_signed_prescription();

CREATE OR REPLACE FUNCTION __SCHEMA__.keep_signed_items() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rx UUID := CASE WHEN TG_OP = 'INSERT' THEN NEW.prescription_id ELSE OLD.prescription_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM __SCHEMA__.prescriptions p WHERE p.id = rx AND p.status <> 'DRAFT') THEN
    RAISE EXCEPTION 'Signed prescriptions cannot be changed' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.prescription_id <> OLD.prescription_id THEN
    RAISE EXCEPTION 'Medicines cannot move between prescriptions' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS keep_signed ON __SCHEMA__.prescription_items;
CREATE TRIGGER keep_signed BEFORE INSERT OR UPDATE OR DELETE ON __SCHEMA__.prescription_items
  FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.keep_signed_items();

-- Readings belong to the visit being written.
CREATE OR REPLACE FUNCTION __SCHEMA__.vitals_need_draft() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM __SCHEMA__.clinical_encounters e WHERE e.id = NEW.encounter_id AND e.status = 'DRAFT') THEN
    RAISE EXCEPTION 'Signed notes cannot be changed' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS vitals_need_draft ON __SCHEMA__.encounter_vitals;
CREATE TRIGGER vitals_need_draft BEFORE INSERT ON __SCHEMA__.encounter_vitals
  FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.vitals_need_draft();

INSERT INTO __SCHEMA__.schema_migration (version)
VALUES ('012_clinical_safety')
ON CONFLICT (version) DO NOTHING;
