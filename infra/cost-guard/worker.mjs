import { cycleStart, decide, groupSum, usageDollars } from './policy.mjs';

export const EXPRESSION = '(http.host in {"yinyangeq.com" "www.yinyangeq.com" "staging.yinyangeq.com"})';
export const DESCRIPTION = 'Listening pool budget circuit breaker — manual reset only';

// Never put provider bodies, expressions, account IDs or URLs in diagnostics.
function issue(stage, status = 0, codes = []) {
  return Object.assign(new Error(stage), { detail: {stage, status, codes} });
}
const detail = (error, stage) => error?.detail ?? {stage, status: 0, codes: []};

async function retry(stage, attempt, sleep) {
  for (let i = 0; ; i++) {
    try { return await attempt(); }
    catch (error) {
      const info = detail(error, stage);
      if (i === 2 || (info.status >= 400 && info.status < 500 && ![408,429].includes(info.status))) throw error;
      console.warn(JSON.stringify({event:'guard-retry', attempt:i+1, ...info}));
      await sleep(500 * 2 ** i);
    }
  }
}

export async function api(env, path, init = {}, fetcher = fetch) {
  const stage = path === '/graphql' ? (init.body.includes('StudioUsage') ? 'studio' : 'analytics')
    : path.includes('billable-usage') ? 'billing' : init.method === 'PATCH' ? 'enable-block' : 'ruleset';
  try {
    const response = await fetcher('https://api.cloudflare.com/client/v4' + path, {
      ...init, headers: { Authorization: `Bearer ${env.COST_GUARD_API_TOKEN}`, 'Content-Type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(6000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.success === false || body.errors?.length) {
      const codes = Array.isArray(body?.errors) ? body.errors.map(x=>x?.code).filter(Number.isSafeInteger).slice(0,4) : [];
      throw issue(stage, response.status, codes);
    }
    return body;
  } catch(error) { throw error?.detail ? error : issue(stage); }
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

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function runGuard(env, {now = new Date(), fetcher = fetch, dryRun = false, sleep = delay} = {}) {
  const base = `/zones/${env.ZONE_ID}/rulesets/${env.RULESET_ID}`;
  const expression = env.BUDGET_EXPRESSION || EXPRESSION;
  async function readRule() {
    const ruleset = (await api(env, base, {}, fetcher)).result;
    const rule = ruleset?.rules?.find(r => r.id === env.RULE_ID);
    assertRule(rule, expression);
    if (typeof rule.enabled !== 'boolean') throw issue('rule-state');
    return rule;
  }
  const rule = await retry('rule-identity', readRule, sleep);
  if (rule.enabled === true) return {status: 'latched', changed: false};
  let metrics, decision, failure;
  try {
    decision = await retry('core-metrics', async () => {
      metrics = await readMetrics(env, now, fetcher);
      return decide(metrics);
    }, sleep);
  } catch (error) {
    failure = detail(error,'core-metrics');
    // Loss of monitoring requests a shutdown too. If the credential or WAF
    // API itself is unavailable, shutdown can fail: this is not a hard cap.
    decision = {trip: true, reasons: ['Monitoring unavailable or response invalid']};
  }
  if (!decision.trip && env.STUDIO_BUCKET_NAME) {
    metrics.studio = await retry('studio', () => studioUsage(env, now, fetcher), sleep).catch(error => ({status:'unavailable', failure:detail(error,'studio')}));
    const count = metrics.studio.operations24h;
    if (count >= STUDIO_DAY_LIMIT) {
      decision = {trip:true, reasons:[`Studio operations24h: ${count} >= ${STUDIO_DAY_LIMIT}`]};
    }
  }
  const studioStatus = metrics?.studio?.status;
  if (!decision.trip || dryRun) return {...(studioStatus ? {studioStatus} : {}), status: decision.trip ? 'would-trip' : 'healthy', changed: false, metrics, reasons: decision.reasons};
  // No position change. Always retain the rule identity and confirm the live
  // enabled state, including when a successful write lost its response.
  const context = {reasons:decision.reasons, ...(failure ? {failure} : {})};
  console.error(JSON.stringify({event:'guard-alert',kind:'shutdown-requested', ...context}));
  await retry('confirm-block', async () => {
    let writeError;
    try {
      await api(env, base + `/rules/${env.RULE_ID}`, {
        method:'PATCH', body:JSON.stringify({action:'block',expression,description:rule.description,enabled:true}),
      }, fetcher);
    } catch (error) { writeError = error; }
    const confirmed = await readRule();
    if (!confirmed.enabled) throw writeError ?? issue('confirm-block');
  }, sleep);
  return {status:'tripped', changed:true, metrics, ...context};
}

// Deduplicate repeated failures on the same warm instance. Only fixed labels
// are sent. The Worker binding restricts the recipient to the lab mailbox.
const previous = new Map();
export async function emailAlert(env,kind,now=Date.now()) {
  if(!env.ALERT_EMAIL || (previous.get(kind)??0)>now)return;
  const messages={
    failed:'A guard check failed. Check the Cloudflare logs and confirm the emergency rule state immediately.',
    tripped:'The cost guard confirmed the emergency block. Review usage before a manual reset.',
    warning:'Studio usage crossed a warning threshold. Check the cost guard metrics.',
    unavailable:'Studio usage analytics are unavailable. Core site monitoring continues.',
    test:'The YinYang EQ cost guard email test succeeded. No action is required.'
  };
  if(!Object.hasOwn(messages,kind))return;
  previous.set(kind, now+3600000);
  try {
    await env.ALERT_EMAIL.send({from:'guard@alerts.yinyangeq.com',to:'yinyangeqlab@gmail.com',
      subject:'YinYang EQ cost guard — '+kind,text:messages[kind]});
    console.log(JSON.stringify({event:'guard-email',kind,status:'accepted'}));
  } catch {
    previous.set(kind, now+300000);
    console.error(JSON.stringify({event:'guard-alert',kind:'email-failed'}));
  }
}

const worker = {
  // No public administrative endpoint. workers.dev, previews and routes must
  // remain disabled, with only the one-minute Cloudflare Cron Trigger enabled.
  async fetch() { return new Response('Not found', {status: 404}); },
  async scheduled(_controller, env) {
    try {
      const result = await runGuard(env);
      console.log(JSON.stringify({event: 'cost-guard', ...result}));
      if (result.status==='tripped') await emailAlert(env,'tripped');
      if (result.studioStatus === 'unavailable' || result.studioStatus === 'warning') {
        console.error(JSON.stringify({event:'guard-alert',kind:'studio',studio:result.metrics.studio}));
        await emailAlert(env,result.studioStatus);
      }
    } catch(error) {
      const failure = detail(error,'guard-check');
      console.error(JSON.stringify({event:'guard-alert',kind:'failed',...failure}));
      await emailAlert(env,'failed');
      throw new Error('Cost guard failed at ' + failure.stage);
    }
  },
};
export default worker;
