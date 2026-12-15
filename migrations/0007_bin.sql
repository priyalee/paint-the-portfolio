-- The admin Bin: postcards and wall marks the owner deleted, kept so they can be restored.
-- A deleted row is moved here (its columns as JSON, a postcard's pictures as blobs) and
-- removed from its own table, so the public site and the wall rules never see it.
-- Rows older than 30 days are cleared automatically (see server/bin.ts).
CREATE TABLE IF NOT EXISTS bin (
  kind        TEXT NOT NULL CHECK (kind IN ('postcard', 'mural', 'splash')),
  id          TEXT NOT NULL,
  data        TEXT NOT NULL,  -- the row's other columns, as JSON
  image       BLOB,           -- postcards only: the front
  back        BLOB,           -- postcards only: the back (NULL for one-sided cards)
  deleted_at  INTEGER NOT NULL,
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS bin_by_time ON bin (deleted_at);
