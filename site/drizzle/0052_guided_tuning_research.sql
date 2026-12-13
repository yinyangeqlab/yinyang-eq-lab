-- One optional research record per Guided tuning session, shared only when the listener chooses
-- "Share this session for research". Ownership lives in submission_owners (record_kind 'guided'),
-- so My data lists it and the shared erasure removes it. No audio, file names, tags or measurements.
CREATE TABLE guided_tuning_sessions(id TEXT PRIMARY KEY NOT NULL,protocol TEXT NOT NULL,notice_version TEXT NOT NULL,start_label TEXT NOT NULL,record TEXT NOT NULL CONSTRAINT guided_tuning_record_json CHECK(json_valid(record)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE guided_tuning_deletion_totals(day TEXT PRIMARY KEY NOT NULL,deleted_count INTEGER NOT NULL CONSTRAINT guided_tuning_deletion_positive CHECK(deleted_count>0));
CREATE TRIGGER guided_tuning_test_owner BEFORE INSERT ON submission_owners WHEN NEW.record_kind='guided' AND NEW.subject_id IN ('owner','invite:layout-test-only') BEGIN SELECT RAISE(ABORT,'Test accounts cannot contribute'); END;
