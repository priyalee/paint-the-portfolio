-- Security alerts for the owner, shown on the admin page's Security tab and by the bell.
-- `network` is a short tag from the network's salted hash (the same network gets the
-- same tag), never the address. `seen_at` is set when the owner opens the Security tab.
CREATE TABLE IF NOT EXISTS admin_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('network-lock', 'site-pause')),
  network TEXT NOT NULL DEFAULT '',
  via TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  seen_at INTEGER
);
CREATE INDEX IF NOT EXISTS admin_events_by_time ON admin_events (created_at);
