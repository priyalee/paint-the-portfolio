import { admin } from './admin';
import { alerts } from './alerts';
import type { Env } from './env';
import { HttpError, fail, json } from './http';
import { postcards } from './postcards';
import { mural, splashes } from './walls';

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

/** Entry point for every /api/* request. */
export async function handle(req: Request, env: Env, ctx?: Ctx): Promise<Response> {
  // Writes must come from the site itself (blocks other sites posting with a visitor's browser).
  if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) {
    return fail(403, 'Requests must come from the site.');
  }

  try {
    const [area, ...rest] = pathParts(req);
    switch (area) {
      case 'health':
        return json({ ok: true });
      case 'content':
        return await content(req, env);
      case 'mural':
        return await mural(req, env, rest);
      case 'splashes':
        return await splashes(req, env, rest);
      case 'postcards':
        return await postcards(req, env, rest, ctx);
      case 'admin':
        return await admin(req, env, rest);
      case 'alerts':
        return await alerts(req, env);
      default:
        return fail(404, 'Not found.');
    }
  } catch (err) {
    if (err instanceof HttpError) return fail(err.status, err.message, err.details, err.headers);
    console.error(err);
    return fail(500, 'Something went wrong — please try again.');
  }
}

/** The /api/… path split into decoded parts; a malformed %-escape is a 400, not a crash. */
function pathParts(req: Request): string[] {
  try {
    return new URL(req.url).pathname
      .replace(/^\/api\/?/, '')
      .split('/')
      .filter(Boolean)
      .map(decodeURIComponent);
  } catch {
    throw new HttpError(400, 'That address could not be read.');
  }
}

/**
 * GET /api/content → the published content, or 204 (no body) when none was
 * published yet, so the site quietly falls back to content.json.
 */
async function content(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Not allowed.');
  const row = await env.DB.prepare('SELECT json, updated_at FROM content WHERE id = 1').first<{
    json: string;
    updated_at: number;
  }>();
  if (!row) return new Response(null, { status: 204, headers: { 'cache-control': 'public, max-age=30' } });
  return new Response(req.method === 'HEAD' ? null : row.json, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=30',
      'last-modified': new Date(row.updated_at).toUTCString(),
    },
  });
}

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // non-browser clients (curl) and same-origin fetches without the header
  return origin === new URL(req.url).origin;
}
