import type { Env } from './env';
import { HttpError, tryRecord } from './http';

/**
 * Wrong-sign-in limits for /admin. Wrong tries are logged per network (a
 * salted hash, never the address) in write_log as kind "admin-fail".
 *
 * - Per network: 10 wrong tries an hour, then that network waits until its
 *   oldest wrong try is an hour old. Covers password and recovery key alike.
 * - Whole site: 50 wrong tries an hour from all networks together pauses
 *   PASSWORD sign-in for everyone, so guessing from many networks gets
 *   nowhere. A password reset with the recovery key still works then (and
 *   signs the owner in), so an attacker can't lock the owner out.
 * - A correct sign-in clears that network's wrong tries, so earlier typos
 *   don't count against the owner for the rest of the hour.
 */

const HOUR = 3600_000;
export const NETWORK_LIMIT = 10;
export const SITE_LIMIT = 50;
/** Say how many tries are left once this many or fewer remain. */
const WARN_FROM = 5;
const KIND = 'admin-fail';

/**
 * Refuses the attempt while a lock is on (429, with `retryAt` and a
 * Retry-After header); otherwise returns how many wrong tries this network
 * already has this hour.
 */
export async function checkLocks(env: Env, who: string, password: boolean): Promise<number> {
  const now = Date.now();
  const mine = await failures(env, now, who);
  if (mine.length >= NETWORK_LIMIT) throw locked('network', unlockAt(mine, NETWORK_LIMIT), now);
  if (password) {
    const all = await failures(env, now);
    if (all.length >= SITE_LIMIT) throw locked('site', unlockAt(all, SITE_LIMIT), now);
  }
  return mine.length;
}

/** What the wrong try was for, shown in the owner's security alerts. */
export type TriedWith = 'password' | 'key' | 'current-password';

/**
 * Logs one wrong try and returns the message to show: `base`, plus how many
 * tries are left once few remain. When this try locks the network, or tips
 * the whole site over its limit, the owner gets a security alert.
 */
export async function recordFailure(env: Env, who: string, before: number, base: string, via: TriedWith): Promise<string> {
  await tryRecord(env, who, KIND, NETWORK_LIMIT, HOUR);
  const left = NETWORK_LIMIT - (before + 1);
  if (left <= 0) await addEvent(env, 'network-lock', who.slice(0, 6), via);
  if (via !== 'key') await alertIfSitePaused(env);
  if (left <= 0) return `${base} — that was the last try: sign-in from this network is now paused for up to an hour.`;
  if (left <= WARN_FROM) return `${base} — ${left} ${left === 1 ? 'try' : 'tries'} left before sign-in is paused for up to an hour.`;
  return `${base}.`;
}

/** One alert per pause: added when the site reaches its limit and none was raised in the last hour. */
async function alertIfSitePaused(env: Env): Promise<void> {
  const now = Date.now();
  const all = await failures(env, now);
  if (all.length < SITE_LIMIT) return;
  const recent = await env.DB.prepare("SELECT 1 FROM admin_events WHERE kind = 'site-pause' AND created_at > ?")
    .bind(now - HOUR)
    .first();
  if (!recent) await addEvent(env, 'site-pause', '', 'password');
}

/** Saves a security alert, keeping only the newest 200. */
async function addEvent(env: Env, kind: 'network-lock' | 'site-pause', network: string, via: TriedWith): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO admin_events (kind, network, via, created_at) VALUES (?, ?, ?, ?)').bind(kind, network, via, Date.now()),
    env.DB.prepare('DELETE FROM admin_events WHERE id NOT IN (SELECT id FROM admin_events ORDER BY id DESC LIMIT 200)'),
  ]);
}

/** A correct sign-in: forget this network's wrong tries. */
export async function clearFailures(env: Env, who: string): Promise<void> {
  await env.DB.prepare('DELETE FROM write_log WHERE ip_hash = ? AND kind = ?').bind(who, KIND).run();
}

/** Times of the wrong tries in the last hour, oldest first: for one network, or the whole site. */
async function failures(env: Env, now: number, who?: string): Promise<number[]> {
  const since = now - HOUR;
  const stmt = who
    ? env.DB.prepare('SELECT at FROM write_log WHERE ip_hash = ? AND kind = ? AND at > ? ORDER BY at').bind(who, KIND, since)
    : env.DB.prepare('SELECT at FROM write_log WHERE kind = ? AND at > ? ORDER BY at').bind(KIND, since);
  const { results } = await stmt.all<{ at: number }>();
  return results.map((r) => r.at);
}

/** When the count drops back under `limit`: the moment the try that tipped it over turns an hour old. */
function unlockAt(times: number[], limit: number): number {
  return times[times.length - limit] + HOUR;
}

function locked(scope: 'network' | 'site', retryAt: number, now: number): HttpError {
  const wait = waitText(retryAt - now);
  const message =
    scope === 'network'
      ? `Too many wrong tries from this network — please try again in ${wait}.`
      : `Too many wrong sign-ins on this site right now, so password sign-in is paused for ${wait}. If this is you, choose "Forgot password?" and use your recovery key.`;
  return new HttpError(429, message, { retryAt, scope }, { 'retry-after': String(Math.max(1, Math.ceil((retryAt - now) / 1000))) });
}

function waitText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}
