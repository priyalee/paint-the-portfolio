import { MARK_ID } from '../src/app/core/wall-limits';
import type { Env } from './env';
import { alertKey } from './alerts';
import { bin, binCount, moveToBin } from './bin';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  Session,
  USERNAME,
  checkPassword,
  endAllSessions,
  endOtherSessions,
  endSession,
  getAccount,
  normaliseUsername,
  otherSessions,
  requireSession,
  saveAccount,
  saveUsername,
  startSession,
} from './auth';
import { HttpError, json, readJson, safeEqual, visitorHash } from './http';
import { checkLocks, clearFailures, recordFailure } from './lockout';
import { MAX_PENDING, POSTCARD_COLUMNS, PostcardRow, RACK_SIZE, image, toPublic } from './postcards';

/** Most cards the Approved record lists (newest approvals first). */
const MAX_APPROVED_LISTED = 500;

const MAX_CONTENT_BYTES = 200_000;

/**
 * Owner-only routes. Sign in first (see auth.ts), then send the session
 * token as "Authorization: Bearer <token>".
 *
 * GET    /api/admin/status            → { setUp }: whether a login exists yet (no sign-in needed)
 * POST   /api/admin/login             { username, password }
 * POST   /api/admin/recover           { key, username, password }: first set-up or forgotten password,
 *                                      with the ADMIN_KEY recovery key; signs in with the new login
 * POST   /api/admin/logout
 * GET    /api/admin/account           → { username, passwordChangedAt, signedInAt, otherDevices }
 * PUT    /api/admin/account           { currentPassword, password?, username? }
 * POST   /api/admin/sessions/others   (signs out every other device)
 * GET    /api/admin/summary           → counts for the Overview tab and sidebar
 * GET    /api/admin/security          → { events, unseen }: sign-in lockouts (see lockout.ts)
 * POST   /api/admin/security/seen     (marks every alert as read)
 * GET    /api/admin/alert-key         (the read-only key for the postcard bell, see alerts.ts)
 * GET    /api/admin/postcards?status=pending|approved|hidden
 *                                    (approved: newest approval first, with approvedAt and onRack)
 * GET    /api/admin/postcards/:id/image   (front)
 * GET    /api/admin/postcards/:id/back    (back, when the card has one)
 * POST   /api/admin/postcards/:id   { status }   ('hidden' = rejected: it shows in the Bin)
 * DELETE /api/admin/postcards/:id   (moves it to the Bin)
 * DELETE /api/admin/mural/:id       (moves it to the Bin)
 * DELETE /api/admin/splashes/:id    (moves it to the Bin)
 * …      /api/admin/bin             (list, restore, delete for good: see bin.ts)
 * PUT    /api/admin/content          (the whole content.json object)
 */
export async function admin(req: Request, env: Env, rest: string[]): Promise<Response> {
  const [area, id, sub] = rest;
  const method = req.method;

  if (area === 'status' && method === 'GET') return json({ setUp: !!(await getAccount(env)) });
  if (area === 'login' && method === 'POST') return login(req, env);
  if (area === 'recover' && method === 'POST') return recover(req, env);
  const session = await requireSession(req, env);

  if (area === 'logout' && method === 'POST') {
    await endSession(env, session);
    return json({ ok: true });
  }
  if (area === 'account' && method === 'GET') {
    const account = await getAccount(env);
    return json({
      username: account?.username ?? null,
      passwordChangedAt: account?.updated_at ?? null,
      signedInAt: session.createdAt,
      otherDevices: await otherSessions(env, session),
    });
  }
  if (area === 'account' && method === 'PUT') return updateAccount(req, env, session);
  if (area === 'sessions' && id === 'others' && method === 'POST') {
    await endOtherSessions(env, session);
    return json({ ok: true });
  }
  if (area === 'summary' && method === 'GET') {
    const [cards, mural, splashes, unseen, binned] = await env.DB.batch([
      env.DB.prepare('SELECT status, COUNT(*) AS n, MAX(created_at) AS newest FROM postcards GROUP BY status'),
      env.DB.prepare('SELECT COUNT(*) AS n FROM mural_claims'),
      env.DB.prepare('SELECT COUNT(*) AS n FROM splashes'),
      env.DB.prepare('SELECT COUNT(*) AS n FROM admin_events WHERE seen_at IS NULL'),
      binCount(env),
    ]);
    const byStatus = new Map((cards.results as { status: string; n: number; newest: number }[]).map((r) => [r.status, r]));
    const count = (r: D1Result) => (r.results[0] as { n: number } | undefined)?.n ?? 0;
    return json({
      postcards: {
        pending: byStatus.get('pending')?.n ?? 0,
        approved: byStatus.get('approved')?.n ?? 0,
        hidden: byStatus.get('hidden')?.n ?? 0,
        newestPending: byStatus.get('pending')?.newest ?? null,
      },
      walls: { mural: count(mural), splashes: count(splashes) },
      security: { unseen: count(unseen) },
      bin: count(binned),
    });
  }
  if (area === 'security' && !id && method === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT id, kind, network, via, created_at, seen_at FROM admin_events ORDER BY id DESC LIMIT 100',
    ).all<{ id: number; kind: string; network: string; via: string; created_at: number; seen_at: number | null }>();
    return json({
      events: results.map((r) => ({ id: r.id, kind: r.kind, network: r.network, via: r.via, createdAt: r.created_at, seen: r.seen_at !== null })),
      unseen: results.filter((r) => r.seen_at === null).length,
    });
  }
  if (area === 'security' && id === 'seen' && method === 'POST') {
    await env.DB.prepare('UPDATE admin_events SET seen_at = ? WHERE seen_at IS NULL').bind(Date.now()).run();
    return json({ ok: true });
  }
  if (area === 'alert-key' && method === 'GET') {
    const key = await alertKey(env);
    if (!key) throw new HttpError(503, 'Admin is not set up yet: add the ADMIN_KEY secret.');
    return json({ alertKey: key });
  }

  if (area === 'postcards') {
    if (!id && method === 'GET') {
      const status = new URL(req.url).searchParams.get('status') ?? 'pending';
      if (!['pending', 'approved', 'hidden'].includes(status)) throw new HttpError(400, 'Unknown status.');
      const approved = status === 'approved';
      const [list, rack] = await env.DB.batch([
        env.DB.prepare(
          `SELECT ${POSTCARD_COLUMNS}, approved_at FROM postcards WHERE status = ?
           ORDER BY ${approved ? 'approved_at IS NULL, approved_at DESC,' : ''} created_at DESC LIMIT ?`,
        )
          // Room for the whole review queue, so no waiting card is ever hidden.
          .bind(status, approved ? MAX_APPROVED_LISTED : MAX_PENDING),
        // The cards the public rack shows right now (the same query as GET /api/postcards).
        env.DB.prepare("SELECT id FROM postcards WHERE status = 'approved' ORDER BY created_at DESC LIMIT ?").bind(RACK_SIZE),
      ]);
      const onRack = new Set((rack.results as { id: string }[]).map((r) => r.id));
      return json(
        (list.results as (PostcardRow & { approved_at: number | null })[]).map((r) => ({
          ...toPublic(r),
          imageUrl: `/api/admin/postcards/${r.id}/image`,
          backUrl: r.has_back ? `/api/admin/postcards/${r.id}/back` : null,
          approvedAt: r.approved_at,
          onRack: onRack.has(r.id),
        })),
      );
    }
    if (id && !MARK_ID.test(id)) throw new HttpError(400, 'Invalid id.');
    if (id && (sub === 'image' || sub === 'back') && method === 'GET') return image(env, id, true, sub === 'back');
    if (id && !sub && method === 'POST') {
      const { status } = await readJson<{ status?: string }>(req);
      if (!status || !['pending', 'approved', 'hidden'].includes(status)) throw new HttpError(400, 'Unknown status.');
      // Approving records when; the time is kept if the card is taken down later.
      const result = await env.DB.prepare(
        "UPDATE postcards SET status = ?1, approved_at = CASE WHEN ?1 = 'approved' THEN ?2 ELSE approved_at END WHERE id = ?3",
      )
        .bind(status, Date.now(), id)
        .run();
      if (!result.meta.changes) throw new HttpError(404, 'That postcard no longer exists.');
      return json({ ok: true });
    }
    if (id && !sub && method === 'DELETE') {
      await moveToBin(env, 'postcard', id, 'That postcard no longer exists.');
      return json({ ok: true });
    }
  }

  if ((area === 'mural' || area === 'splashes') && id && method === 'DELETE') {
    if (!MARK_ID.test(id)) throw new HttpError(400, 'Invalid id.');
    await moveToBin(env, area === 'mural' ? 'mural' : 'splash', id, 'That mark is already gone.');
    return json({ ok: true });
  }

  if (area === 'bin') return bin(req, env, rest.slice(1));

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

/**
 * POST /api/admin/login: username and password. Wrong tries count towards the
 * lockouts (see lockout.ts); a correct one clears this network's count.
 */
async function login(req: Request, env: Env): Promise<Response> {
  const who = await visitorHash(req, env);
  const body = await readJson(req);
  const account = await getAccount(env);
  if (!account) {
    if (!env.ADMIN_KEY) throw new HttpError(503, 'Admin is not set up yet: add the ADMIN_KEY secret.');
    throw new HttpError(409, 'There is no login yet. Create one with your recovery key first.');
  }
  const before = await checkLocks(env, who, true);
  const username = normaliseUsername(body['username']);
  const password = typeof body['password'] === 'string' ? body['password'] : '';
  if (!(await checkPassword(account, username, password))) {
    throw new HttpError(401, await recordFailure(env, who, before, 'Wrong username or password', 'password'));
  }
  await clearFailures(env, who);
  return json({ token: await startSession(env), username: account.username });
}

/**
 * POST /api/admin/recover: the recovery key plus a new username and password.
 * Creates the login the first time, or replaces a forgotten password. Every
 * device is signed out, then this one is signed in with the new login. It
 * still works while password sign-in is paused site-wide, so nobody can lock
 * the owner out; a wrong key counts towards this network's lockout.
 */
async function recover(req: Request, env: Env): Promise<Response> {
  if (!env.ADMIN_KEY) throw new HttpError(503, 'There is no recovery key: add the ADMIN_KEY secret.');
  const who = await visitorHash(req, env);
  const body = await readJson(req);
  const username = normaliseUsername(body['username']);
  const password = typeof body['password'] === 'string' ? body['password'] : '';
  checkNewLogin(username, password);
  const before = await checkLocks(env, who, false);
  if (typeof body['key'] !== 'string' || !safeEqual(body['key'], env.ADMIN_KEY)) {
    throw new HttpError(401, await recordFailure(env, who, before, 'Wrong recovery key', 'key'));
  }
  await clearFailures(env, who);
  await saveAccount(env, username, password);
  await endAllSessions(env);
  return json({ token: await startSession(env), username });
}

/**
 * PUT /api/admin/account: changes the password and/or the username. Always
 * needs the current password. A new password signs out every other device
 * (and gives the postcard bell a new key).
 */
async function updateAccount(req: Request, env: Env, session: Session): Promise<Response> {
  const body = await readJson(req);
  const account = await getAccount(env);
  if (!account) throw new HttpError(409, 'There is no login yet. Create one with your recovery key first.');
  const newPassword = typeof body['password'] === 'string' ? body['password'] : null;
  const username = body['username'] === undefined ? account.username : normaliseUsername(body['username']);
  checkNewLogin(username, newPassword ?? 'x'.repeat(PASSWORD_MIN));

  const who = await visitorHash(req, env);
  const before = await checkLocks(env, who, true);
  const current = typeof body['currentPassword'] === 'string' ? body['currentPassword'] : '';
  if (!(await checkPassword(account, account.username, current))) {
    throw new HttpError(403, await recordFailure(env, who, before, 'Your current password is wrong', 'current-password'));
  }
  await clearFailures(env, who);

  if (newPassword !== null) {
    await saveAccount(env, username, newPassword);
    await endOtherSessions(env, session);
  } else if (username !== account.username) {
    await saveUsername(env, username);
  }
  return json({ ok: true, username });
}

function checkNewLogin(username: string, password: string): void {
  if (!USERNAME.test(username)) {
    throw new HttpError(400, 'Usernames are 3–32 characters: letters, numbers, dots, dashes or underscores.');
  }
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new HttpError(400, `Passwords need ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`);
  }
}
