import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Static file serving for the web client, mounted alongside the read API.
 *
 * Same origin as `/api/*` on purpose: the client fetches its own server, so there is no CORS
 * configuration to get wrong and no second port to keep running. It is also why this lives in the
 * API module rather than in a separate process — one `npm run dev` serves the whole thing.
 */

const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

export type StaticFile = { body: Buffer; contentType: string };

/**
 * Reads a file out of `web/`, or returns null if there is nothing to serve.
 *
 * **Containment is the whole job here.** `pathname` arrives from the network, so the resolved path
 * is checked to be inside `web/` before anything is read — otherwise `/../../data/snapshot.json`,
 * or any other traversal, turns a dev server into a file exfiltration endpoint. Normalising alone
 * is not enough; the check is on the resolved absolute path, and it requires a separator after the
 * root so that a sibling directory named `web-secrets` cannot satisfy a bare prefix test.
 */
export async function readStatic(pathname: string): Promise<StaticFile | null> {
  const decoded = decodeURIComponent(pathname);
  const relative = normalize(decoded === '/' ? '/index.html' : decoded).replace(/^(\.\.[/\\])+/, '');
  const file = resolve(join(WEB_ROOT, relative));
  if (file !== WEB_ROOT && !file.startsWith(WEB_ROOT + sep)) return null;

  try {
    const body = await readFile(file);
    return { body, contentType: TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}
