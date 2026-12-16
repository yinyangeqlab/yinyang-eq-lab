ALTER TABLE companion_library_grants ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE companion_library_grants ADD COLUMN linked_at INTEGER NOT NULL DEFAULT 0;
