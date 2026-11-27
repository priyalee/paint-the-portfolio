import type { Env } from './env';
import { HttpError, randomToken, safeEqual, sha256 } from './http';

/**
 * The owner's sign-in for /admin.
 *
 * - Normally: a username and password the owner chooses on the admin page's
 *   Account tab. The password is kept only as a salted PBKDF2-SHA256 hash.
 * - Recovery: the ADMIN_KEY secret also signs in, but only so the owner can
 *   set up the login the first time or reset a forgotten password.
 *
 * Signing in returns a random session token. The browser keeps it until the
 * tab closes and sends it as "Authorization: Bearer <token>"; the database
 * keeps only its hash.
 */

/** Most PBKDF2 rounds Cloudflare Workers allow. */
const ITERATIONS = 100_000;
/** A sign-in ends after this long without use (the browser also forgets it when the tab closes). */
const SESSION_IDLE_MS = 12 * 3600_000;
/** Refresh a session's expiry at most this often, rather than on every request. */
const SESSION_REFRESH_MS = 3600_000;

export const USERNAME = /^[a-z0-9._-]{3,32}$/;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export interface Account {
  username: string;
  password_hash: string;
  salt: string;
  iterations: number;
}

export interface Session {
  tokenHash: string;
  via: 'password' | 'key';
}

export function normaliseUsername(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export async function getAccount(env: Env): Promise<Account | null> {
  return env.DB.prepare('SELECT username, password_hash, salt, iterations FROM admin_account WHERE id = 1').first<Account>();
}

/** PBKDF2-SHA256 of the password, as hex. */
export async function hashPassword(password: string, saltHex: string, iterations: number): Promise<string> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations },
    material,
    256,
  );
  return toHex(new Uint8Array(bits));
}

/** Checks a username and password. Always does the full hash, so a wrong username takes as long as a wrong password. */
export async function checkPassword(account: Account | null, username: string, password: string): Promise<boolean> {
  const salt = account?.salt ?? '00'.repeat(16);
  const hash = await hashPassword(password, salt, account?.iterations ?? ITERATIONS);
  if (!account) return false;
  const nameOk = safeEqual(username, account.username);
  const passOk = safeEqual(hash, account.password_hash);
  return nameOk && passOk;
}

/** Saves a new username and password (replacing any old ones). */
export async function saveAccount(env: Env, username: string, password: string): Promise<void> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPassword(password, salt, ITERATIONS);
  await env.DB.prepare(
    `INSERT INTO admin_account (id, username, password_hash, salt, iterations, updated_at) VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET username = excluded.username, password_hash = excluded.password_hash,
       salt = excluded.salt, iterations = excluded.iterations, updated_at = excluded.updated_at`,
  )
    .bind(username, hash, salt, ITERATIONS, Date.now())
    .run();
}

/** Starts a sign-in and returns the token for the browser. Old, expired sign-ins are pruned on the way. */
export async function startSession(env: Env, via: Session['via']): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO admin_sessions (token_hash, via, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(
      await sha256(token),
      via,
      now,
      now + SESSION_IDLE_MS,
    ),
    env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now),
  ]);
  return token;
}

/** The sign-in behind this request's bearer token, or a 401 asking to sign in again. */
export async function requireSession(req: Request, env: Env): Promise<Session> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Please sign in.');
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare('SELECT via, expires_at FROM admin_sessions WHERE token_hash = ?')
    .bind(tokenHash)
    .first<{ via: Session['via']; expires_at: number }>();
  const now = Date.now();
  if (!row || row.expires_at < now) throw new HttpError(401, 'Your sign-in has ended — please sign in again.');
  if (row.expires_at - now < SESSION_IDLE_MS - SESSION_REFRESH_MS) {
    await env.DB.prepare('UPDATE admin_sessions SET expires_at = ? WHERE token_hash = ?').bind(now + SESSION_IDLE_MS, tokenHash).run();
  }
  return { tokenHash, via: row.via };
}

export async function endSession(env: Env, session: Session): Promise<void> {
  await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(session.tokenHash).run();
}

/** Signs out every other device (after the login changes); this one becomes a normal password sign-in. */
export async function endOtherSessions(env: Env, session: Session): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash != ?').bind(session.tokenHash),
    env.DB.prepare("UPDATE admin_sessions SET via = 'password' WHERE token_hash = ?").bind(session.tokenHash),
  ]);
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
