-- Lets the admin sign-in count wrong tries across the whole site (not just per network) quickly.
CREATE INDEX IF NOT EXISTS write_log_by_kind ON write_log (kind, at);
