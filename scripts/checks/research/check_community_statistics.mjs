// The Community estimate rests on random pairs, sides and songs, and on counting each side correctly.
// The draws are scripted here, and the catalogs are small enough to calculate by hand.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { routeWorld } from '../../route-fixture.mjs';

const lib = name => `site/lib/${name}.ts`;
function load(name, deps = {}, random = crypto) {
  const exports = {}, code = ts.transpileModule(readFileSync(lib(name), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, crypto: random, TextEncoder, TextDecoder, Date, Response, Request, URL, Headers, Uint32Array, console,
    require: id => { assert.ok(id in deps, `${name} needs ${id}`); return deps[id]; } });
  return exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-12, `${label}: ${actual} instead of ${expected}`);
const estimator = load('community-estimator'), method = load('community-method'), rig = load('reference-rig');
const v2 = load('community-v2-analyses', { '@/lib/community-estimator': estimator, '@/lib/community-method': method, '@/lib/reference-rig': rig });

// 1. Ten rows follow the drawn numbers, and a number at the limit is drawn again.
{
  const world = await routeWorld([]), { sql, env: { DB: db } } = world;
  // Each row draws a pair (of 3), a side (of 2) and a song (of 3). 2^32 is not a multiple of 3, so its last value is refused.
  const refused = 0xFFFFFFFF, draws = [refused, 2, 1, 1, 0, 0, refused, 2], expected = [[2, 1, 1], [0, 0, 2]];
  for (let i = 2; i < 10; i++) {
    const row = [i % 3, (i >> 1) % 2, (i * 2 + 1) % 3];
    draws.push(row[0] + 3 * i, row[1] + 2 * i, row[2] + 3 * i);
    expected.push(row);
  }
  const random = {
    randomUUID: () => crypto.randomUUID(),
    getRandomValues(values) { assert.ok(draws.length, 'no more draws than rows need'); values[0] = draws.shift(); return values; },
  };
  const input = load('request-json'), admin = load('admin-contributions', { '@/lib/request-json': input }), notice = load('community-notice');
  const permission = load('community-server', { '@/lib/admin-contributions': admin, '@/lib/community-notice': notice });
  const type = load('target-type'), listening = load('listening');
  const reference = load('community-reference', {
    '@/lib/community-method': method, '@/lib/request-json': input, '@/lib/admin-contributions': admin, '@/lib/community-server': permission,
    '@/lib/community-notice': notice, '@/lib/target-type': type, '@/lib/listening': listening, '@/lib/reference-rig': rig,
    '@/lib/target-context-version': load('target-context-version', { '@/lib/curve-version': load('curve-version'), '@/lib/target-type': type }),
    '@/lib/matched-listening': load('matched-listening', { '@/lib/listening': listening }),
    '@/lib/music-catalog': { listeningPool: ['s0', 's1', 's2'].map((url, i) => ({ url, duration: 60, sha256: String(i).repeat(64) })) },
  }, random);
  const { subject, session } = world.listener(), ids = ['a', 'b', 'c'].map(letter => letter.repeat(8) + '-0000-4000-8000-000000000000');
  ids.forEach((id, i) => world.record('targets', { id, name: 'Fixture ' + i, creator: 'Fixture', points: JSON.stringify([[20, i], [20000, i]]), status: 'approved', headphone_type: 'ie' }));
  await permission.communityPermissionStatement(db, subject, true).run();
  await reference.startReference(db, subject, session, true, 'ie', 'a'.repeat(64), '711');
  const pairs = [[0, 1], [0, 2], [1, 2]], rows = sql.prepare('SELECT * FROM community_reference_assignments ORDER BY ordinal').all();
  assert.deepEqual(rows.map(row => [row.target_a_id, row.target_b_id, row.recording_id]),
    expected.map(([pair, flip, song]) => [ids[pairs[pair][flip]], ids[pairs[pair][1 - flip]], 's' + song]));
  assert.equal(draws.length, 0, 'every draw was used');
}

// 2. Type and rig classes differ, and the Other curve appears on both sides. For a listener with 711 in-ear headphones,
//    p matches by type only, q by rig only, and r by both.
{
  const curves = [{ id: 'p', type: 'ie', rig: '5128' }, { id: 'q', type: 'oe', rig: '711' }, { id: 'r', type: 'ie', rig: '711' }];
  const pairIndex = { pq: 0, pr: 1, qr: 2 };
  let next = 0;
  const block = (id, rows) => ({ id, subject: id, createdAt: 0, trials: rows.map(([a, b, result], ordinal) =>
    ({ id: 't' + next++, pairIndex: pairIndex[[a, b].sort().join('')], probability: 1 / 3, a, b, result, ordinal, answeredAt: 1 })) });
  const times = (count, row) => Array.from({ length: count }, () => row);
  const catalog = (id, listenerRig, blocks) => ({ id, method: method.COMMUNITY_METHOD, month: '2026-12', listenerType: 'ie', listenerRig, curves, blocks });
  const answers = block('answers', [...times(4, ['q', 'r', 'a']), ['r', 'q', 'a'], ...times(3, ['p', 'r', 'a']), ...times(2, ['p', 'r', 'b'])]);
  const skipped = block('skipped', [...times(9, ['p', 'r', 'a']), ['q', 'r', 'skip']]);
  const main = catalog('main', '711', [answers, skipped]), unknown = catalog('unknown', 'unknown', [block('other', times(10, ['p', 'r', 'a']))]);
  // q wins 4 of 5 against r; p wins 3 of 5 against r.
  close(v2.mixedShare([main], 'ie', 'type').otherShare, 4 / 5, 'share of the Other curve by type');
  close(v2.mixedShare([main], 'ie', 'rig').otherShare, 3 / 5, 'share of the Other curve by rig');
  const scores = axis => plain(Object.fromEntries(v2.matchedAnalysis(main, axis).rows.map(row => [row.id, row.score])));
  const byType = scores('type'), byRig = scores('rig');
  assert.deepEqual([Object.keys(byType).sort(), Object.keys(byRig).sort()], [['p', 'r'], ['q', 'r']]);
  close(byType.p, .6, 'p by type'); close(byType.r, .4, 'r by type'); close(byRig.q, .8, 'q by rig'); close(byRig.r, .2, 'r by rig');
  const done = plain(v2.completion([main]));
  assert.deepEqual(done.skipsByPairClass.type, { matched: 0, mixed: 1, 'both-other': 0 });
  assert.deepEqual(done.skipsByPairClass.rig, { matched: 1, mixed: 0, 'both-other': 0 });
  const report = v2.v2Report([main, unknown], 1e13).types[0];
  assert.deepEqual([report.typeTrigger.completeBlocks, report.rigTrigger.completeBlocks], [2, 1], 'a listener without a known rig counts for type only');
}

// 3. Pair averages, coverage and the cycle warning do not depend on which curve was Sound A.
{
  let next = 0;
  const row = (pairIndex, a, b, result, probability = 1 / 3) => ({ id: 'x' + next++, pairIndex, probability, a, b, result });
  const times = (count, make) => Array.from({ length: count }, make);
  const block = { subject: 'one', trials: [...times(4, () => row(0, 'b', 'a', 'a')), row(0, 'a', 'b', 'a'), ...times(5, () => row(1, 'c', 'a', 'b'))] };
  const estimate = estimator.communityEstimate(['a', 'b', 'c'], [block]);
  assert.deepEqual(plain(estimate.pairs), [{ pair: ['a', 'b'], mean: .2, accounts: 1, ties: 0 }, { pair: ['a', 'c'], mean: 1, accounts: 1, ties: 0 }]);
  close(estimate.coverage, 2 / 3, 'coverage of three pairs');
  assert.deepEqual(plain(estimate.rows.map(item => item.exposedAccounts)), [1, 1, 1]);
  const four = estimator.communityEstimate(['a', 'b', 'c', 'd'], [{ subject: 'four', trials: times(10, () => row(0, 'b', 'a', 'a', 1 / 6)) }]);
  close(four.coverage, 1 / 6, 'coverage of six pairs');
  // a beats b, b beats c and c beats a, with the second curve of every pair as Sound A.
  const cycle = [() => row(0, 'b', 'a', 'b'), () => row(1, 'c', 'a', 'a'), () => row(2, 'c', 'b', 'b')];
  assert.equal(estimator.communityEstimate(['a', 'b', 'c'], [{ subject: 'cycle', trials: times(10, (_, i) => cycle[i % 3]()) }]).cycle, true);
  const repeated = plain(block); repeated.trials[1].id = repeated.trials[0].id;
  assert.throws(() => estimator.communityEstimate(['a', 'b', 'c'], [repeated]), /Duplicate/);
  const odd = plain(block); odd.trials[3].probability = .5;
  assert.throws(() => estimator.communityEstimate(['a', 'b', 'c'], [odd]), /Unknown sampling/);
}
console.log('PASS Community statistics: drawn pairs, sides and songs, both label axes, both side orders.');
process.exit(0);
