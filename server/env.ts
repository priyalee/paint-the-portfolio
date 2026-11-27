/** Bindings and secrets available to the /api functions (see wrangler.toml). */
export interface Env {
  DB: D1Database;
  /**
   * Recovery key for /admin. The owner normally signs in with the username and
   * password they set on the admin page; this key only signs in to set those up
   * the first time or to reset a forgotten password.
   */
  ADMIN_KEY?: string;
  /** Salt for hashing visitor IPs (rate limiting only). */
  IP_SALT?: string;
  /** Optional: Resend API key, to get an email when a postcard arrives. */
  RESEND_API_KEY?: string;
  /** Optional: the address those emails go to. */
  NOTIFY_EMAIL?: string;
}
