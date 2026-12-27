// Calls the real API routes over the real database schema in memory. No network and no participant data.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

export const ORIGIN = 'https://fixture.invalid';
/** Every write is counted against the caller's address, so these two tables also change when a request is refused. */
const COUNTERS = ['public_write_limits', 'public_write_penalties'];
const hash = text => createHash('sha256').update(text).digest('hex');
const agreement = readFileSync('site/lib/vote-data-notice.ts', 'utf8').match(/VOTE_DATA_NOTICE_VERSION = "([^"]+)"/)[1];

/** The part of Cloudflare's D1 interface that the site uses, over SQLite. */
function memoryDatabase() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON');
  for (const name of readdirSync('site/drizzle').filter(name => name.endsWith('.sql')).sort()) sql.exec(readFileSync('site/drizzle/' + name, 'utf8'));
  const run = (query, args, asArrays = false) => {
    const statement = sql.prepare(query);
    if (!statement.columns().length) return { results: [], success: true, meta: { changes: Number(statement.run(...args).changes) } };
    if (asArrays) statement.setReturnArrays(true);
    return { results: statement.all(...args), success: true, meta: { changes: 0 } };
  };
  const statement = (query, args = []) => ({
    bind: (...next) => statement(query, next),
    execute: () => run(query, args),
    run: async () => run(query, args),
    all: async () => run(query, args),
    raw: async () => run(query, args, true).results,
    first: async () => run(query, args).results[0] ?? null,
  });
  return {
    sql,
    DB: {
      prepare: query => statement(query),
      async batch(items) {
        sql.exec('BEGIN');
        try {
          const results = items.map(item => item.execute());
          sql.exec('COMMIT');
          return results;
        } catch (error) {
          sql.exec('ROLLBACK');
          throw error;
        }
      },
    },
  };
}

/** Bundles the route files with their real libraries. Only the Workers runtime and the request headers are made up. */
async function bundle(names, env, requests) {
  const provided = {
    'cloudflare:workers': 'export const env = fixture.env;',
    'next/headers': 'export const headers = async () => fixture.requests.getStore().headers;',
  };
  const result = await build({
    stdin: { contents: names.map((name, index) => `export * as route${index} from './app/api/${name}/route';`).join('\n'), resolveDir: resolve('site') },
    bundle: true, platform: 'node', packages: 'external', format: 'cjs', write: false, logLevel: 'error',
    alias: { '@': resolve('site') }, tsconfig: resolve('site/tsconfig.json'),
    plugins: [{
      name: 'runtime',
      setup(setup) {
        setup.onResolve({ filter: /^(cloudflare:workers|next\/headers)$/ }, args => ({ path: args.path, namespace: 'runtime' }));
        setup.onLoad({ filter: /.*/, namespace: 'runtime' }, args => ({ contents: provided[args.path] }));
      },
    }],
  });
  const compiled = { exports: {} };
  new Function('module', 'exports', 'require', 'fixture', result.outputFiles[0].text)(compiled, compiled.exports, createRequire(import.meta.url), { env, requests });
  return Object.fromEntries(names.map((name, index) => [name, compiled.exports['route' + index]]));
}

/** `names` are folders below site/app/api, for example "targets" or "listening-audio/[id]". */
export async function routeWorld(names) {
  const { sql, DB } = memoryDatabase();
  const requests = new AsyncLocalStorage();
  const admin = { bearer: randomBytes(32).toString('hex') };
  const env = { DB, OWNER_ANALYTICS_TOKEN: admin.bearer, ABUSE_RATE_SECRET: randomBytes(32).toString('hex') };
  const routes = await bundle(names, env, requests);

  const columns = table => sql.prepare(`SELECT name, type, "notnull" AS needed, dflt_value AS fallback FROM pragma_table_info(?)`).all(table);
  /** Adds one row. Columns that must have a value and are not named get 0 or an empty text. */
  function record(table, row) {
    const full = { ...row };
    for (const column of columns(table)) if (!(column.name in full) && column.needed && column.fallback === null) full[column.name] = /INT|REAL/i.test(column.type) ? 0 : '';
    const keys = Object.keys(full);
    sql.prepare(`INSERT INTO ${table}(${keys.join()}) VALUES(${keys.map(() => '?').join()})`).run(...keys.map(key => full[key]));
    return full;
  }

  /** Adds rows from before today's rules: the triggers that guard new rows are set aside for the length of `work`. */
  function asHistory(work) {
    const triggers = sql.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger'").all();
    for (const trigger of triggers) sql.exec(`DROP TRIGGER "${trigger.name}"`);
    const result = work();
    for (const trigger of triggers) sql.exec(trigger.sql);
    return result;
  }

  /** A signed-in listener. `agreed` is the data agreement that the listening tools need. */
  function listener({ agreed = true, songs = false } = {}) {
    const id = randomUUID(), access = randomBytes(32).toString('base64url'), session = hash(randomBytes(32).toString('hex')), seconds = Math.floor(Date.now() / 1000);
    const person = { subject: 'browser:' + id, session, cookie: '__Host-yinyangeq_tester=' + access };
    record('private_tester_invites', { id: 'open-' + id, label: 'Fixture', code_hash: 'unused-' + id, created_at: seconds, code_expires_at: seconds, redeemed_at: seconds, session_hash: hash(access), session_expires_at: seconds + 86400 });
    record('privacy_accounts', { subject_id: person.subject, submissions_enabled: agreed ? 1 : 0, share_music: songs ? 1 : 0, ...(agreed ? { agreement_version: agreement, agreed_at: 1 } : {}) });
    record('privacy_sessions', { token_hash: session, subject_id: person.subject, expires_at: Date.now() + 86_400_000 });
    return person;
  }
  const own = (kind, id, person) => record('submission_owners', { record_kind: kind, record_id: id, subject_id: person.subject, session_hash: person.session });

  function find(path) {
    for (const name of names) {
      const keys = [], pattern = name.replace(/\[(\w+)\]/g, (_, key) => { keys.push(key); return '([^/]+)'; });
      const match = path.match(new RegExp(`^/api/${pattern}$`));
      if (match) return { route: routes[name], params: Object.fromEntries(keys.map((key, index) => [key, decodeURIComponent(match[index + 1])])) };
    }
    return assert.fail('No route in this fixture answers ' + path);
  }

  /** One request. `as` is a listener or `admin`; without it nobody is signed in. `counted` keeps the request limits running. */
  async function call(method, path, { as = {}, body, headers = {}, origin = ORIGIN, counted = false } = {}) {
    const request = new Request(ORIGIN + path, {
      method,
      headers: {
        'CF-Connecting-IP': '192.0.2.1', Origin: origin,
        ...(as.session ? { 'x-yinyang-data-session': as.session, Cookie: as.cookie } : {}),
        ...(as.bearer ? { Authorization: 'Bearer ' + as.bearer } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const { route, params } = find(new URL(request.url).pathname);
    assert.ok(route[method], `${path} answers ${method}`);
    if (!counted) sql.exec(`DELETE FROM ${COUNTERS[0]}`);
    const response = await requests.run(request, () => route[method](request, { params: Promise.resolve(params) }));
    const text = await response.text();
    return {
      status: response.status, headers: response.headers, text,
      json: response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : null,
      private: /no-store/.test(response.headers.get('Cache-Control') ?? ''),
    };
  }

  const tables = sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name).filter(name => !COUNTERS.includes(name));
  /** Everything stored, to prove that a refused request changed nothing. */
  const stored = () => JSON.stringify(tables.map(name => [name, sql.prepare(`SELECT * FROM ${name}`).all()]));
  const count = (table, where = '1', ...args) => sql.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get(...args).n;

  return { sql, env, admin, record, asHistory, listener, own, call, stored, count, names };
}
