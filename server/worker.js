// One "space" per set of paired devices, addressed by a random key only those devices hold. No accounts.
// Each space is a Durable Object with its own SQLite database: project documents, and media in 1 MB pieces.
import { DurableObject } from 'cloudflare:workers';

const CHUNK = 1024 * 1024;
const SPACE_LIMIT = 900 * CHUNK; // the free plan gives one space 1 GB
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS', 'access-control-max-age': '86400' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    // WebSockets cannot send headers, so theirs carries the key in the query.
    const key = url.pathname === '/live' ? url.searchParams.get('key') : request.headers.get('authorization')?.replace(/^Bearer /, '');
    if (!/^[A-Z0-9]{26}$/.test(key ?? '')) return json({ error: 'Not paired.' }, 401);
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { return await env.SPACES.get(env.SPACES.idFromName(hash)).fetch(request); }
    catch { return json({ error: 'The free cloud limit for today is used up. Sync resumes by itself.' }, 429); }
  },
};

export class Space extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, rev INTEGER, deleted INTEGER, media TEXT, doc TEXT);
      CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, size INTEGER, done INTEGER);
      CREATE TABLE IF NOT EXISTS pieces (id TEXT, n INTEGER, data BLOB, PRIMARY KEY (id, n));`);
  }
  rows(q, ...args) { return this.sql.exec(q, ...args).toArray(); }

  async fetch(request) {
    const url = new URL(request.url), [, kind, id, piece] = url.pathname.split('/'), method = request.method;
    if (kind === 'live') {
      if (request.headers.get('upgrade') !== 'websocket') return json({ error: 'WebSocket only.' }, 426);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server); // sleeps between messages, which keeps it free
      return new Response(null, { status: 101, webSocket: client });
    }
    if (kind === 'index') return json({ projects: this.rows('SELECT id, rev, deleted FROM projects'), used: this.sql.databaseSize, limit: SPACE_LIMIT });
    if (id && !/^[a-z0-9]{1,20}$/i.test(id)) return json({ error: 'Bad id.' }, 400);
    if (kind === 'project') return this.project(method, id, request);
    if (kind === 'media') return this.media(method, id, piece, request);
    return json({ error: 'Not found.' }, 404);
  }

  async project(method, id, request) {
    const now = this.rows('SELECT * FROM projects WHERE id = ?', id)[0];
    if (method === 'GET') return now && !now.deleted ? json({ rev: now.rev, doc: JSON.parse(now.doc) }) : json({ error: 'Gone.' }, 404);
    const body = await request.json();
    // Only a change made on top of the newest version is accepted; otherwise the device keeps both.
    if ((now?.rev ?? 0) !== body.base) return json({ error: 'Changed elsewhere.', rev: now?.rev ?? 0 }, 409);
    const rev = (now?.rev ?? 0) + 1, gone = method === 'DELETE';
    const media = gone ? [] : (body.doc.assets ?? []).map(a => String(a.id));
    // every file the project needs must have arrived, or other devices would get a broken project
    if (media.some(m => !this.rows('SELECT done FROM media WHERE id = ?', m)[0]?.done)) return json({ error: 'Media still uploading.', rev: now?.rev ?? 0 }, 409);
    this.sql.exec('INSERT OR REPLACE INTO projects VALUES (?, ?, ?, ?, ?)', id, rev, gone ? 1 : 0, JSON.stringify(media), gone ? '' : JSON.stringify(body.doc));
    this.sweep();
    for (const socket of this.ctx.getWebSockets()) try { socket.send('changed'); } catch { /* closing */ }
    return json({ rev });
  }

  /** Drops media that no project uses any more. */
  sweep() {
    const used = new Set(this.rows('SELECT media FROM projects').flatMap(r => JSON.parse(r.media)));
    for (const { id } of this.rows('SELECT id FROM media WHERE done = 1')) if (!used.has(id)) { this.sql.exec('DELETE FROM pieces WHERE id = ?', id); this.sql.exec('DELETE FROM media WHERE id = ?', id); }
  }

  async media(method, id, piece, request) {
    const meta = this.rows('SELECT * FROM media WHERE id = ?', id)[0];
    if (piece === undefined) {
      if (method === 'GET') return json({ done: !!meta?.done, size: meta?.size ?? 0 });
      const { size } = await request.json(); // start or finish an upload
      if (meta?.done) return json({ done: true });
      const have = this.rows('SELECT COALESCE(SUM(LENGTH(data)), 0) AS n FROM pieces WHERE id = ?', id)[0].n;
      if (have !== size && this.sql.databaseSize + size - have > SPACE_LIMIT) return json({ error: 'Your cloud space is full (1 GB). Delete a synced project to make room.' }, 507);
      this.sql.exec('INSERT OR REPLACE INTO media VALUES (?, ?, ?)', id, size, have === size ? 1 : 0);
      return json({ done: have === size });
    }
    const n = Number(piece);
    if (method === 'GET') {
      const row = this.rows('SELECT data FROM pieces WHERE id = ? AND n = ?', id, n)[0];
      return row ? new Response(row.data, { headers: CORS }) : json({ error: 'Gone.' }, 404);
    }
    if (!meta) return json({ error: 'Start the upload first.' }, 409);
    const data = await request.arrayBuffer();
    if (data.byteLength > CHUNK || n * CHUNK >= meta.size) return json({ error: 'Too big.' }, 413);
    if (this.sql.databaseSize + data.byteLength > SPACE_LIMIT) return json({ error: 'Your cloud space is full (1 GB). Delete a synced project to make room.' }, 507);
    this.sql.exec('INSERT OR REPLACE INTO pieces VALUES (?, ?, ?)', id, n, data);
    return json({ ok: true });
  }

  webSocketMessage() { /* devices only listen */ }
  webSocketClose(socket) { try { socket.close(); } catch { /* already closed */ } }
}
