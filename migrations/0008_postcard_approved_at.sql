-- When each postcard was approved, for the admin's Approved record.
-- Cards approved before this change keep NULL ("approval date not recorded").
-- It is kept if the card is later taken down, so the record still knows when it was approved.
ALTER TABLE postcards ADD COLUMN approved_at INTEGER;
CREATE INDEX IF NOT EXISTS postcards_by_approval ON postcards (status, approved_at DESC);
