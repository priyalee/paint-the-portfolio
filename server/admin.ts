import { MARK_ID } from '../src/app/core/wall-limits';
import type { Env } from './env';
import { alertKey } from './alerts';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  Session,
  USERNAME,
  checkPassword,
  endOtherSessions,
  endSession,
  getAccount,
  normaliseUsername,
  requireSession,
  saveAccount,
  startSession,
} from './auth';
import { HttpError, json, readJson, recentCount, safeEqual, tryRecord, visitorHash } from './http';
import { MAX_PENDING, POSTCARD_COLUMNS, PostcardRow, image, toPublic } from './postcards';

const MAX_CONTENT_BYTES = 200_000;
/** Wrong sign-ins allowed per network per hour; after that it is locked out for up to an hour. */
const FAILED_LOGINS_PER_HOUR = 10;
const HOUR = 3600_000;

/**
 * Owner-only routes. Sign in first (see auth.ts), then send the session
 * token as "Authorization: Bearer <token>".
 *
 * POST   /api/admin/login             { username, password } or { key } (the ADMIN_KEY recovery key)
 * POST   /api/admin/logout
 * GET    /api/admin/account           → { username (null until set up), via: 'password' | 'key' }
 * PUT    /api/admin/account           { username, password, currentPassword? }
 * GET    /api/admin/alert-key         (the read-only key for the postcard bell, see alerts.ts)
 * GET    /api/admin/postcards?status=pending|approved|hidden
 * GET    /api/admin/postcards/:id/image   (front)
 * GET    /api/admin/postcards/:id/back    (back, when the card has one)
 * POST   /api/admin/postcards/:id   { status }
 * DELETE /api/admin/postcards/:id
 * DELETE /api/admin/mural/:id
 * DELETE /api/admin/splashes/:id
 * PUT    /api/admin/content          (the whole content.json object)
 */
export async function admin(req: Request, env: Env, rest: string[]): Promise<Response> {
  const [area, id, sub] = rest;
  const method = req.method;

  if (area === 'login' && method === 'POST') return login(req, env);
  const session = await requireSession(req, env);

  if (area === 'logout' && method === 'POST') {
    await endSession(env, session);
    return json({ ok: true });
  }
  if (area === 'account' && method === 'GET') {
    const account = await getAccount(env);
    return json({ username: account?.username ?? null, via: session.via });
  }
  if (area === 'account' && method === 'PUT') return updateAccount(req, env, session);
  if (area === 'alert-key' && method === 'GET') {
    const key = await alertKey(env);
    if (!key) throw new HttpError(503, 'Admin is not set up yet: add the ADMIN_KEY secret.');
    return json({ alertKey: key });
  }

  if (area === 'postcards') {
    if (!id && method === 'GET') {
      const status = new URL(req.url).searchParams.get('status') ?? 'pending';
      if (!['pending', 'approved', 'hidden'].includes(status)) throw new HttpError(400, 'Unknown status.');
      const { results } = await env.DB.prepare(
        `SELECT ${POSTCARD_COLUMNS} FROM postcards WHERE status = ? ORDER BY created_at DESC LIMIT ?`,
      )
        // Room for the whole review queue, so no waiting card is ever hidden.
        .bind(status, MAX_PENDING)
        .all<PostcardRow>();
      return json(
        results.map((r) => ({
          ...toPublic(r),
          imageUrl: `/api/admin/postcards/${r.id}/image`,
          backUrl: r.has_back ? `/api/admin/postcards/${r.id}/back` : null,
        })),
      );
    }
    if (id && !MARK_ID.test(id)) throw new HttpError(400, 'Invalid id.');
    if (id && (sub === 'image' || sub === 'back') && method === 'GET') return image(env, id, true, sub === 'back');
    if (id && !sub && method === 'POST') {
      const { status } = await readJson<{ status?: string }>(req);
      if (!status || !['pending', 'approved', 'hidden'].includes(status)) throw new HttpError(400, 'Unknown status.');
      const result = await env.DB.prepare('UPDATE postcards SET status = ? WHERE id = ?').bind(status, id).run();
      if (!result.meta.changes) throw new HttpError(404, 'That postcard no longer exists.');
      return json({ ok: true });
    }
    if (id && !sub && method === 'DELETE') {
      const result = await env.DB.prepare('DELETE FROM postcards WHERE id = ?').bind(id).run();
      if (!result.meta.changes) throw new HttpError(404, 'That postcard no longer exists.');
      return json({ ok: true });
    }
  }

  if ((area === 'mural' || area === 'splashes') && id && method === 'DELETE') {
    if (!MARK_ID.test(id)) throw new HttpError(400, 'Invalid id.');
    const table = area === 'mural' ? 'mural_claims' : 'splashes';
    const result = await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
    if (!result.meta.changes) throw new HttpError(404, 'That mark is already gone.');
    return json({ ok: true });
  }

  if (area === 'content' && method === 'PUT') {
    const content = await readJson(req, MAX_CONTENT_BYTES);
    if (typeof content['name'] !== 'string') throw new HttpError(400, 'That does not look like site content.');
    await env.DB.prepare(
      `INSERT INTO content (id, json, updated_at) VALUES (1, ?, ?)
       ON CONFLICT (id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
    )
      .bind(JSON.stringify(content), Date.now())
      .run();
    return json({ ok: true });
  }

  throw new HttpError(404, 'Not found.');
}

/** POST /api/admin/login: username + password, or the recovery key. Wrong tries count towards the lockout. */
async function login(req: Request, env: Env): Promise<Response> {
  const who = await visitorHash(req, env);
  await refuseIfLockedOut(env, who);
  const body = await readJson(req);
  const account = await getAccount(env);

  if (typeof body['key'] === 'string') {
    if (!env.ADMIN_KEY) throw new HttpError(503, 'There is no recovery key: add the ADMIN_KEY secret.');
    if (!safeEqual(body['key'], env.ADMIN_KEY)) {
      await recordFailure(env, who);
      throw new HttpError(401, 'Wrong recovery key.');
    }
    return json({ token: await startSession(env, 'key'), username: account?.username ?? null, via: 'key' });
  }

  if (!account) {
    if (!env.ADMIN_KEY) throw new HttpError(503, 'Admin is not set up yet: add the ADMIN_KEY secret.');
    throw new HttpError(
      409,
      'No username and password yet. Sign in once with your recovery key (your old admin key), then set them up on the Account tab.',
    );
  }
  const username = normaliseUsername(body['username']);
  const password = typeof body['password'] === 'string' ? body['password'] : '';
  if (!(await checkPassword(account, username, password))) {
    await recordFailure(env, who);
    throw new HttpError(401, 'Wrong username or password.');
  }
  return json({ token: await startSession(env, 'password'), username: account.username, via: 'password' });
}

/**
 * PUT /api/admin/account: sets or changes the username and password.
 * Changing them needs the current password, unless this sign-in used the
 * recovery key (first set-up, or a forgotten password). Every other device
 * is signed out afterwards, and the postcard bell gets a new key.
 */
async function updateAccount(req: Request, env: Env, session: Session): Promise<Response> {
  const body = await readJson(req);
  const username = normaliseUsername(body['username']);
  const password = typeof body['password'] === 'string' ? body['password'] : '';
  if (!USERNAME.test(username)) {
    throw new HttpError(400, 'Usernames are 3–32 characters: letters, numbers, dots, dashes or underscores.');
  }
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new HttpError(400, `Passwords need ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`);
  }

  const account = await getAccount(env);
  if (account && session.via === 'password') {
    const who = await visitorHash(req, env);
    await refuseIfLockedOut(env, who);
    const current = typeof body['currentPassword'] === 'string' ? body['currentPassword'] : '';
    if (!(await checkPassword(account, account.username, current))) {
      await recordFailure(env, who);
      throw new HttpError(403, 'Your current password is wrong.');
    }
  }

  await saveAccount(env, username, password);
  await endOtherSessions(env, session);
  return json({ ok: true, username });
}

async function refuseIfLockedOut(env: Env, who: string): Promise<void> {
  if ((await recentCount(env, who, 'admin-fail', HOUR)) >= FAILED_LOGINS_PER_HOUR) {
    throw new HttpError(429, 'Too many wrong tries from this network — please try again in an hour.');
  }
}

async function recordFailure(env: Env, who: string): Promise<void> {
  await tryRecord(env, who, 'admin-fail', FAILED_LOGINS_PER_HOUR, HOUR);
}
