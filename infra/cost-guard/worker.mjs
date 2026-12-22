import { cycleStart, decide, groupSum, usageDollars } from './policy.mjs';

export const EXPRESSION = '(http.host in {"yinyangeq.com" "www.yinyangeq.com" "staging.yinyangeq.com"})';
export const DESCRIPTION = 'Listening pool budget circuit breaker — manual reset only';

export async function api(env, path, init = {}, fetcher = fetch) {
  const response = await fetcher('https://api.cloudflare.com/client/v4' + path, {
    ...init,
    headers: { Authorization: `Bearer ${env.COST_GUARD_API_TOKEN}`, 'Content-Type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Cloudflare API ${response.status} at ${path.split('?')[0]}`);
  const body = await response.json();
  if (body.success === false || body.errors?.length) throw new Error('Cloudflare API rejected request');
  return body;
}

export async function readMetrics(env, now = new Date(), fetcher = fetch) {
  const start = cycleStart(now, Number(env.BILLING_CYCLE_DAY || 18));
  const end = now.toISOString();
  const date = d => d.toISOString().slice(0, 10);
  const workers = (alias, from) => `${alias}: workersInvocationsAdaptive(limit: 1, filter: {scriptName: $script, datetime_geq: "${from.toISOString()}", datetime_leq: $end}) { sum { requests cpuTimeUs } }`;
  const d1 = (alias, from) => `${alias}: d1AnalyticsAdaptiveGroups(limit: 1, filter: {databaseId: $database, date_geq: "${date(from)}", date_leq: "${date(now)}"}) { sum { rowsRead rowsWritten } }`;
  // D1 date-level windows deliberately include the whole preceding UTC day,
  // rather than understating usage at midnight. No listener rows are queried.
  const query = `query CostGuard($account: string!, $script: string!, $database: string!, $end: string!) {
    viewer { accounts(filter: {accountTag: $account}) {
      ${workers('short', new Date(+now - 15 * 60_000))}
      ${workers('day', new Date(+now - 24 * 3600_000))}
      ${workers('cycle', start)}
      ${d1('dbDay', new Date(+now - 24 * 3600_000))}
      ${d1('dbCycle', start)}
    } }
  }`;
  const [billing, analytics] = await Promise.all([
    api(env, `/accounts/${env.ACCOUNT_ID}/billable-usage`, {}, fetcher),
    api(env, '/graphql', { method: 'POST', body: JSON.stringify({query, variables: {account: env.ACCOUNT_ID, script: env.APP_SCRIPT, database: env.DATABASE_ID, end}}) }, fetcher),
  ]);
  const accounts = analytics.data?.viewer?.accounts;
  if (!Array.isArray(accounts) || accounts.length !== 1) throw new Error('Analytics account missing');
  const a = accounts[0];
  return {
    usageDollars: usageDollars(billing),
    requests15m: groupSum(a.short, 'requests'),
    requests24h: groupSum(a.day, 'requests'),
    requestsCycle: groupSum(a.cycle, 'requests'),
    cpu15mMs: groupSum(a.short, 'cpuTimeUs') / 1000,
    cpu24hMs: groupSum(a.day, 'cpuTimeUs') / 1000,
    cpuCycleMs: groupSum(a.cycle, 'cpuTimeUs') / 1000,
    reads24h: groupSum(a.dbDay, 'rowsRead'), writes24h: groupSum(a.dbDay, 'rowsWritten'),
    readsCycle: groupSum(a.dbCycle, 'rowsRead'), writesCycle: groupSum(a.dbCycle, 'rowsWritten'),
  };
}

// Count all operations as a conservative upper bound on GET and HEAD. Keep this
// separate: an unavailable optional dataset must not take down the whole site.
const STUDIO_DAY_LIMIT = 100_000;
export async function studioUsage(env, now, fetcher) {
  const query = `query StudioUsage($account: string!, $bucket: string!, $short: Time!, $day: Time!, $end: Time!) {
    viewer { accounts(filter: {accountTag: $account}) {
      recent: r2OperationsAdaptiveGroups(limit: 1, filter: {bucketName: $bucket, datetime_geq: $short, datetime_leq: $end}) { sum { requests } }
      storage: r2StorageAdaptiveGroups(limit: 1, filter: {bucketName: $bucket, datetime_geq: $day, datetime_leq: $end}, orderBy: [datetime_DESC]) {
        max { payloadSize metadataSize objectCount uploadCount }
        dimensions { datetime }
      }
      daily: r2OperationsAdaptiveGroups(limit: 1, filter: {bucketName: $bucket, datetime_geq: $day, datetime_leq: $end}) { sum { requests } }
    } }
  }`;
  const variables = {account:env.ACCOUNT_ID, bucket:env.STUDIO_BUCKET_NAME,
    short:new Date(+now-900_000).toISOString(), day:new Date(+now-86_400_000).toISOString(), end:now.toISOString()};
  const response = await api(env,'/graphql',{method:'POST',body:JSON.stringify({query,variables})},fetcher);
  const accounts = response.data?.viewer?.accounts;
  if (!Array.isArray(accounts) || accounts.length !== 1) throw Error('Missing Studio metrics');
  const operations15m = groupSum(accounts[0].recent,'requests');
  const operations24h = groupSum(accounts[0].daily,'requests');
  // Read the latest snapshot. Adding successive samples would count the same
  // files repeatedly. Keep advisory limits separate from the site cutoff.
  const counts = {operations15m,operations24h};
  const warnings = [];
  if (operations15m >= 2500 || operations24h >= 25000) warnings.push('operations');
  try {
    return studioSnapshot(accounts[0], counts, warnings);
  } catch {
    // Bad storage data must never discard a valid operation count.
    return {...counts,status:'unavailable',warnings,storage:null};
  }
}

function studioSnapshot(account, counts, warnings) {
  const samples = account.storage;
  if (!Array.isArray(samples) || samples.length > 1) throw Error('Invalid Studio storage metrics');
  let storage = null;
  if (samples.length) {
    const {payloadSize,metadataSize,objectCount,uploadCount} = samples[0].max;
    if (![payloadSize,metadataSize,objectCount,uploadCount].every(n => Number.isSafeInteger(n) && n >= 0)) {
      throw Error('Invalid Studio storage snapshot');
    }
    const bytes = payloadSize + metadataSize;
    if (bytes >= 100_000_000) warnings.push('bytes');
    if (objectCount > 2) warnings.push('objects');
    if (uploadCount > 0) warnings.push('incomplete-uploads');
    storage = {bytes,objectCount,uploadCount,asOf:samples[0].dimensions?.datetime};
  }
  const status = warnings.length ? 'warning' : storage && account.daily.length ? 'normal' : 'no-data';
  return {status,...counts,storage,warnings};
}

export function assertRule(rule, expression = EXPRESSION) {
  if (rule?.action !== 'block' || rule?.expression !== expression || !rule?.description?.startsWith(DESCRIPTION)) throw new Error('Budget rule identity changed; refusing to edit another rule');
}

export async function runGuard(env, {now = new Date(), fetcher = fetch, dryRun = false} = {}) {
  const base = `/zones/${env.ZONE_ID}/rulesets/${env.RULESET_ID}`;
  const ruleset = (await api(env, base, {}, fetcher)).result;
  const rule = ruleset?.rules?.find(r => r.id === env.RULE_ID);
  assertRule(rule, env.BUDGET_EXPRESSION || EXPRESSION);
  if (rule.enabled === true) return {status: 'latched', changed: false};
  let metrics, decision;
  try {
    metrics = await readMetrics(env, now, fetcher);
    decision = decide(metrics);
  } catch {
    // Loss of monitoring requests a shutdown too. If the credential or WAF
    // API itself is unavailable, shutdown can fail: this is not a hard cap.
    decision = {trip: true, reasons: ['Monitoring unavailable or response invalid']};
  }
  if (!decision.trip && env.STUDIO_BUCKET_NAME) {
    metrics.studio = await studioUsage(env, now, fetcher).catch(() => ({status:'unavailable'}));
    const count = metrics.studio.operations24h;
    if (count >= STUDIO_DAY_LIMIT) {
      decision = {trip:true, reasons:[`Studio operations24h: ${count} >= ${STUDIO_DAY_LIMIT}`]};
    }
  }
  const studioStatus = metrics?.studio?.status;
  if (!decision.trip || dryRun) return {...(studioStatus ? {studioStatus} : {}), status: decision.trip ? 'would-trip' : 'healthy', changed: false, metrics, reasons: decision.reasons};
  const updated = (await api(env, base + `/rules/${env.RULE_ID}`, {
    method: 'PATCH', body: JSON.stringify({action: 'block', expression: env.BUDGET_EXPRESSION || EXPRESSION, description: DESCRIPTION, enabled: true, position: {index: 1}}),
  }, fetcher)).result;
  const confirmed = updated?.rules?.find(r => r.id === env.RULE_ID);
  assertRule(confirmed, env.BUDGET_EXPRESSION || EXPRESSION);
  if (confirmed.enabled !== true) throw new Error('Budget shutdown was not confirmed');
  return {status: 'tripped', changed: true, metrics, reasons: decision.reasons};
}

const worker = {
  // No public administrative endpoint. workers.dev, previews and routes must
  // remain disabled, with only the one-minute Cloudflare Cron Trigger enabled.
  async fetch() { return new Response('Not found', {status: 404}); },
  async scheduled(_controller, env) {
    const result = await runGuard(env);
    console.log(JSON.stringify({event: 'cost-guard', ...result}));
  },
};
export default worker;
