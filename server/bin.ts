import { MURAL } from '../src/app/shared/art/mural';
import { MARK_ID, wallName } from '../src/app/core/wall-limits';
import type { Env } from './env';
import { HttpError, json } from './http';

/**
 * The admin Bin. Deleting a postcard or a wall mark moves it here instead of
 * erasing it; rejected (hidden) postcards are listed here too. From the Bin
 * each item can be restored or deleted for good. Deleted items are cleared
 * automatically after BIN_DAYS days, so the bin can't fill the database.
 *
 * GET    /api/admin/bin                          → { items, keepDays }
 * DELETE /api/admin/bin                          (empty the bin: everything in it, for good)
 * POST   /api/admin/bin/:kind/:id/restore        (kind: postcard | mural | splash)
 * DELETE /api/admin/bin/:kind/:id                (delete that item for good)
 * GET    /api/admin/bin/postcard/:id/image|back  (a deleted postcard's pictures)
 */
export const BIN_DAYS = 30;
const BIN_MS = BIN_DAYS * 24 * 3600_000;

type Kind = 'postcard' | 'mural' | 'splash';
const KINDS: Kind[] = ['postcard', 'mural', 'splash'];
const TABLE: Record<Kind, string> = { postcard: 'postcards', mural: 'mural_claims', splash: 'splashes' };
const SHAPE_LABEL = new Map(MURAL.shapes.map((s) => [s.id, s.label]));

/**
 * The SQL that copies one row into the bin (its columns as JSON). Each is
 * paired with a DELETE in one batch, so a row is never in both places or lost.
 */
const COPY: Record<Kind, string> = {
  postcard: `INSERT OR REPLACE INTO bin (kind, id, data, image, back, deleted_at)
    SELECT 'postcard', id, json_object('message', message, 'sender', sender, 'image_type', image_type,
      'back_type', back_type, 'status', status, 'created_at', created_at, 'ip_hash', ip_hash,
      'approved_at', approved_at), image, back, ?2
    FROM postcards WHERE id = ?1`,
  mural: `INSERT OR REPLACE INTO bin (kind, id, data, deleted_at)
    SELECT 'mural', id, json_object('region_id', region_id, 'color', color, 'name', name, 'place', place,
      'created_at', created_at, 'token_hash', token_hash, 'ip_hash', ip_hash), ?2
    FROM mural_claims WHERE id = ?1`,
  splash: `INSERT OR REPLACE INTO bin (kind, id, data, deleted_at)
    SELECT 'splash', id, json_object('x', x, 'y', y, 'seed', seed, 'size', size, 'color', color, 'name', name,
      'place', place, 'created_at', created_at, 'token_hash', token_hash, 'ip_hash', ip_hash), ?2
    FROM splashes WHERE id = ?1`,
};

/** The SQL that puts one binned row back in its own table (skipped if its place was taken meanwhile). */
const RESTORE: Record<Kind, string> = {
  postcard: `INSERT INTO postcards (id, message, sender, image, image_type, back, back_type, status, created_at, ip_hash, approved_at)
    SELECT id, json_extract(data, '$.message'), json_extract(data, '$.sender'), image, json_extract(data, '$.image_type'),
      back, json_extract(data, '$.back_type'), json_extract(data, '$.status'), json_extract(data, '$.created_at'),
      json_extract(data, '$.ip_hash'), json_extract(data, '$.approved_at')
    FROM bin WHERE kind = 'postcard' AND id = ?1
    ON CONFLICT DO NOTHING`,
  mural: `INSERT INTO mural_claims (id, region_id, color, name, place, created_at, token_hash, ip_hash)
    SELECT id, json_extract(data, '$.region_id'), json_extract(data, '$.color'), json_extract(data, '$.name'),
      json_extract(data, '$.place'), json_extract(data, '$.created_at'), json_extract(data, '$.token_hash'),
      json_extract(data, '$.ip_hash')
    FROM bin WHERE kind = 'mural' AND id = ?1
    ON CONFLICT DO NOTHING`,
  splash: `INSERT INTO splashes (id, x, y, seed, size, color, name, place, created_at, token_hash, ip_hash)
    SELECT id, json_extract(data, '$.x'), json_extract(data, '$.y'), json_extract(data, '$.seed'),
      json_extract(data, '$.size'), json_extract(data, '$.color'), json_extract(data, '$.name'),
      json_extract(data, '$.place'), json_extract(data, '$.created_at'), json_extract(data, '$.token_hash'),
      json_extract(data, '$.ip_hash')
    FROM bin WHERE kind = 'splash' AND id = ?1
    ON CONFLICT DO NOTHING`,
};

/** Moves a postcard or wall mark to the bin. Throws 404 when it no longer exists. */
export async function moveToBin(env: Env, kind: Kind, id: string, gone: string): Promise<void> {
  const [, removed] = await env.DB.batch([
    env.DB.prepare(COPY[kind]).bind(id, Date.now()),
    env.DB.prepare(`DELETE FROM ${TABLE[kind]} WHERE id = ?`).bind(id),
  ]);
  if (!removed.meta.changes) throw new HttpError(404, gone);
  await purge(env);
}

export async function bin(req: Request, env: Env, rest: string[]): Promise<Response> {
  const [kindPart, id, action] = rest;
  const method = req.method;

  if (!kindPart && method === 'GET') return json({ items: await list(env), keepDays: BIN_DAYS });
  if (!kindPart && method === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM bin'),
      env.DB.prepare("DELETE FROM postcards WHERE status = 'hidden'"),
    ]);
    return json({ ok: true });
  }

  const kind = KINDS.find((k) => k === kindPart);
  if (!kind || !id || !MARK_ID.test(id)) throw new HttpError(400, 'Unknown bin item.');

  if (kind === 'postcard' && (action === 'image' || action === 'back') && method === 'GET') {
    return picture(env, id, action === 'back');
  }

  if (action === 'restore' && method === 'POST') {
    // A rejected postcard is still in the postcards table: back to the waiting list.
    const rejected = kind === 'postcard'
      ? await env.DB.prepare("UPDATE postcards SET status = 'pending' WHERE id = ? AND status = 'hidden'").bind(id).run()
      : null;
    if (rejected?.meta.changes) return json({ ok: true, restoredTo: 'pending' });

    const row = await env.DB.prepare('SELECT data FROM bin WHERE kind = ? AND id = ?').bind(kind, id).first<{ data: string }>();
    if (!row) throw new HttpError(404, 'That item is no longer in the bin.');
    // One batch: put it back, then take it out of the bin only if it really went back.
    const [, out] = await env.DB.batch([
      env.DB.prepare(RESTORE[kind]).bind(id),
      env.DB.prepare(`DELETE FROM bin WHERE kind = ?1 AND id = ?2 AND EXISTS (SELECT 1 FROM ${TABLE[kind]} WHERE id = ?2)`).bind(kind, id),
    ]);
    if (!out.meta.changes) {
      throw new HttpError(
        409,
        kind === 'mural'
          ? 'Someone else has painted that mural shape since. Remove their shape first, or delete this one for good.'
          : 'It could not be put back: something with the same id is already there.',
      );
    }
    const data = JSON.parse(row.data) as { status?: string };
    return json({ ok: true, restoredTo: kind === 'postcard' ? data.status : 'wall' });
  }

  if (!action && method === 'DELETE') {
    const statements = [env.DB.prepare('DELETE FROM bin WHERE kind = ? AND id = ?').bind(kind, id)];
    // A rejected postcard lives in the postcards table.
    if (kind === 'postcard') statements.push(env.DB.prepare("DELETE FROM postcards WHERE id = ? AND status = 'hidden'").bind(id));
    const results = await env.DB.batch(statements);
    if (!results.some((r) => r.meta.changes)) throw new HttpError(404, 'That item is no longer in the bin.');
    return json({ ok: true });
  }

  throw new HttpError(404, 'Not found.');
}

/** How many items the bin holds (for the Overview and the sidebar). */
export function binCount(env: Env): D1PreparedStatement {
  return env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM bin WHERE deleted_at >= ?) + (SELECT COUNT(*) FROM postcards WHERE status = 'hidden') AS n",
  ).bind(Date.now() - BIN_MS);
}

/** Clears deleted items older than BIN_DAYS. Runs whenever something is binned or the bin is opened. */
async function purge(env: Env): Promise<void> {
  await env.DB.prepare('DELETE FROM bin WHERE deleted_at < ?').bind(Date.now() - BIN_MS).run();
}

interface BinRow {
  kind: Kind;
  id: string;
  data: string;
  has_back: number;
  deleted_at: number;
}

async function list(env: Env) {
  await purge(env);
  const [binned, rejected] = await env.DB.batch([
    env.DB.prepare('SELECT kind, id, data, back IS NOT NULL AS has_back, deleted_at FROM bin ORDER BY deleted_at DESC'),
    env.DB.prepare(
      "SELECT id, message, sender, created_at, back IS NOT NULL AS has_back FROM postcards WHERE status = 'hidden' ORDER BY created_at DESC",
    ),
  ]);
  const deleted = (binned.results as unknown as BinRow[]).map((r) => {
    const d = JSON.parse(r.data) as Record<string, string | number | null>;
    const base = {
      kind: r.kind,
      id: r.id,
      state: 'deleted' as const,
      deletedAt: r.deleted_at,
      purgeAt: r.deleted_at + BIN_MS,
      createdAt: Number(d['created_at']),
    };
    if (r.kind === 'postcard') {
      return {
        ...base,
        from: String(d['sender'] ?? ''),
        message: String(d['message'] ?? ''),
        was: String(d['status'] ?? 'pending'),
        imageUrl: `/api/admin/bin/postcard/${r.id}/image`,
        backUrl: r.has_back ? `/api/admin/bin/postcard/${r.id}/back` : null,
      };
    }
    return {
      ...base,
      name: wallName(String(d['name'] ?? '')),
      place: String(d['place'] ?? ''),
      color: String(d['color'] ?? '#999999'),
      label: r.kind === 'mural' ? `Mural: ${SHAPE_LABEL.get(String(d['region_id'])) ?? 'shape'}` : 'Splash',
    };
  });
  const hidden = (rejected.results as { id: string; message: string; sender: string; created_at: number; has_back: number }[]).map((r) => ({
    kind: 'postcard' as const,
    id: r.id,
    state: 'rejected' as const,
    createdAt: r.created_at,
    from: r.sender,
    message: r.message,
    imageUrl: `/api/admin/postcards/${r.id}/image`,
    backUrl: r.has_back ? `/api/admin/postcards/${r.id}/back` : null,
  }));
  return [...deleted, ...hidden];
}

/** One side of a deleted postcard (admin only). */
async function picture(env: Env, id: string, back: boolean): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT ${back ? 'back' : 'image'} AS bytes, json_extract(data, '$.${back ? 'back_type' : 'image_type'}') AS type
     FROM bin WHERE kind = 'postcard' AND id = ?`,
  )
    .bind(id)
    .first<{ bytes: ArrayBuffer | number[] | null; type: string | null }>();
  if (!row?.bytes || !row.type) throw new HttpError(404, 'Not found.');
  const bytes = row.bytes instanceof ArrayBuffer ? row.bytes : new Uint8Array(row.bytes);
  return new Response(bytes, {
    headers: { 'content-type': row.type, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
  });
}
