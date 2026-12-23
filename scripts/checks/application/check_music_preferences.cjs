const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
function load(file, imports = {}, nodeEnv = "development") {
  const fixtureModule = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module: fixtureModule, exports: fixtureModule.exports, require: id => { if (id in imports) return imports[id]; throw Error(`Unexpected import: ${id}`); }, Response, Set, Date, process: {env:{NODE_ENV:nodeEnv}} });
  return fixtureModule.exports;
}
const { musicVoteOrder, musicVoteLabel, musicRankScore, rankMusic, musicCommunityRank, musicRotation, musicReview, playbackGain, playbackTarget, ownDownvotes, withoutOwnDownvotes, rememberedMusicChoices } = load('site/lib/music-preferences.ts');
assert.deepEqual(["pass", null, "keep"].sort((a,b)=>musicVoteOrder(a)-musicVoteOrder(b)).map(musicVoteLabel),["Upvoted","Unrated","Downvoted"]);
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalogImports = Object.fromEntries(['permission-music','listening-pool-original-audio','music-candidates','shantae-cc-tracks','shantae-audio','listening-pool-local','listening-pool-measurements'].map(name=>['@/data/'+name+'.json',json('site/data/'+name+'.json')]));
const catalog = load('site/lib/music-catalog.ts',catalogImports);
const productionCatalog = load('site/lib/music-catalog.ts',catalogImports,'production');
assert.equal(productionCatalog.listeningPool.length,208);
assert(productionCatalog.listeningPool.every(t=>!t.fileUrl.includes('__local-listening-pool')));
assert.equal(productionCatalog.listeningPool.filter(t=>t.fileUrl.startsWith('/api/listening-audio/')).length,208);
const manifest = json('site/data/listening-pool-audio-manifest.json');
const withdrawn = [
  "fma-54d7ba3e8787",
  "fma-67e25b62a103",
  "fma-8f38b160217c",
  "fma-dafd1173d5a8",
  "fma-eb7cc008e243",
  "fma-f81fbc6ed159",
  "fma-fed3d92e511c",
  "jason-1461212007",
  "jason-1512249349",
  "jason-2564538229",
  "jason-274836058",
  "jason-2865556487",
  "jason-3773044507",
  "library-015",
  "library-032",
  "shantae-1948514459"
];
for (const id of withdrawn) assert.ok(!Object.hasOwn(manifest, id), id);
assert.deepEqual(productionCatalog.listeningPool.map(t=>t.fileUrl.split('/').pop()).sort().join(','), Object.keys(manifest).sort().join(','));
const tracks = catalog.listeningPool;
assert.equal(tracks.length,208);
assert.equal(new Set(tracks.map(t=>t.url)).size,208);
assert.equal(new Set(tracks.map(t=>t.songFamily || t.url)).size,201);
const counts = Object.fromEntries(tracks.map((t, i) => [t.url, { keep: i, pass: 0 }]));
const pool = musicRotation(tracks, counts, () => .4);
assert.equal(pool.length, 201);
assert.equal(new Set(pool.map(t => t.url)).size, 201);
assert.deepEqual(musicRotation(tracks, {}, () => .4), pool);
assert.equal(musicRotation([{ url: 'x', group: 'unmeasured' }], {}).length, 1);
const versions = [{url:'a1',songFamily:'a'}, {url:'a2',songFamily:'a'}, {url:'b'}];
assert.equal(musicRotation(versions, {}, () => .1).length, 2);
assert(musicRotation(versions, {}, () => .1).some(t => t.url === 'a1'));
assert(musicRotation(versions, {}, () => .9).some(t => t.url === 'a2'));
assert.equal(musicReview({keep:0,pass:49}).flagged, false);
assert.equal(musicReview({keep:0,pass:50}).flagged, true);
assert.equal(musicReview({keep:25,pass:25}).flagged, false);
assert.equal(musicReview({keep:10,pass:40}).flagged, true);
assert.equal(musicReview({keep:20,pass:30}).flagged, false);
assert.equal(rankMusic([{ url: 'a' }, { url: 'b' }], { a: { keep: 1, pass: 0 }, b: { keep: 9, pass: 1 } })[0].url, 'b');
// Community positions must match the rated-only library, never catalog order.
const rankFixture=[{url:'unrated'}, {url:'down'}, {url:'middle'}, {url:'best'}, {url:'tied'}];
const rankCounts={down:{keep:0,pass:8},middle:{keep:2,pass:2},best:{keep:9,pass:1},tied:{keep:9,pass:1}};
assert.equal(musicCommunityRank(rankFixture,rankCounts,'unrated'),null);
assert.equal(musicCommunityRank(rankFixture,{},'best'),null);
assert.equal(musicCommunityRank(rankFixture,rankCounts,'best').position,1);
assert.equal(musicCommunityRank(rankFixture,rankCounts,'tied').position,2);
assert.equal(musicCommunityRank(rankFixture,rankCounts,'middle').position,3);
assert.equal(musicCommunityRank(rankFixture,rankCounts,'down').position,4);
assert.equal(musicCommunityRank(rankFixture,rankCounts,'down').total,4);
rankCounts.down={keep:100,pass:0};
assert.equal(musicCommunityRank(rankFixture,rankCounts,'down').position,1);
assert.equal(musicCommunityRank(rankFixture,rankCounts,'best').position,2);
delete rankCounts.down;
assert.equal(musicCommunityRank(rankFixture,rankCounts,'down'),null);
assert.equal(musicCommunityRank(rankFixture,rankCounts,'best').total,3);
const dreams=[{integrated_lufs:-14.7,true_peak_dbtp:0},{integrated_lufs:-11,true_peak_dbtp:.3}];
assert.equal(playbackTarget(dreams),-16);
assert(Math.abs(20*Math.log10(playbackGain(-14.7)) + 1.3) < 1e-10);
assert(Math.abs(20*Math.log10(playbackGain(-11)) + 5) < 1e-10);
assert.equal(playbackTarget([{integrated_lufs:-25,true_peak_dbtp:-3}]),-23);
assert.equal(playbackGain(undefined),1);
// A listener's own downvotes take songs out of their own rotation only. Upvotes, undone votes and community
// tallies change nothing, and a listener who downvoted everything still gets music.
{
  const four = [{url:'a1',songFamily:'a'}, {url:'a2',songFamily:'a'}, {url:'b'}, {url:'c'}];
  assert.deepEqual([...ownDownvotes({a1:'pass', b:'keep', c:undefined})], ['a1']);
  assert.deepEqual([...withoutOwnDownvotes(four, {})].map(t => t.url), ['a1','a2','b','c']);
  assert.deepEqual([...withoutOwnDownvotes(four, {b:'keep'})].map(t => t.url), ['a1','a2','b','c']);
  assert.deepEqual([...withoutOwnDownvotes(four, {a1:'pass', c:'pass'})].map(t => t.url), ['a2','b']);
  assert.deepEqual([...withoutOwnDownvotes(four, {a1:'pass', a2:'pass', b:'pass', c:'pass'})].map(t => t.url), ['a1','a2','b','c']);
  assert.deepEqual([...withoutOwnDownvotes(four, {'not-in-the-pool':'pass'})].map(t => t.url), ['a1','a2','b','c']);
  const mine = { [tracks[0].url]: 'pass', [tracks[5].url]: 'pass', [tracks[9].url]: 'keep' };
  const left = withoutOwnDownvotes(tracks, mine);
  assert.equal(left.length, tracks.length - 2);
  for (let seed = 1; seed <= 50; seed++) {
    const cycle = musicRotation(left, counts, (s => () => { s = (1664525 * s + 1013904223) >>> 0; return s / 4294967296; })(seed)).map(t => t.url);
    assert(!cycle.includes(tracks[0].url) && !cycle.includes(tracks[5].url));
  }
  // No browser storage here: the cached votes read as none instead of throwing.
  assert.deepEqual({ ...rememberedMusicChoices() }, {});
  const engine = fs.readFileSync(path.join(root, 'site/components/use-music-engine.tsx'), 'utf8');
  assert.match(engine, /if \(!fixedReferenceProtocol\) \{\s+const usable = curatedMusic\.filter\(track => !excluded\.has\(track\.url\) && \(!included \|\| included\.has\(track\.url\)\)\);\s+const kept = new Set\(withoutOwnDownvotes\(usable, musicVotesReadyRef\.current \? musicChoicesRef\.current : rememberedMusicChoices\(\)\)\);/, 'the player takes only the listener\'s own downvotes out of their rotation, and never in the fixed reference protocol');
  assert.doesNotMatch(engine, /musicRotation\([^)]*musicCounts/, 'community tallies never reach the sampler');
  // Each run records how many songs the listener's own downvotes took out (a count, never which songs).
  assert.match(engine, /let ownDownvoteSkips = 0;\s+if \(!fixedReferenceProtocol\) \{[\s\S]*?ownDownvoteSkips = usable\.length - kept\.size;\s+\}/);
  assert.match(engine, /setMeta\(\{ songTitle: track\.title, songArtist: track\.artist, songAlbum: track\.album, recordingId: track\.url, ownDownvoteSkips, /);
  assert.match(engine, /recordingId: string; ownDownvoteSkips\?: number;/);
  const session = fs.readFileSync(path.join(root, 'site/components/use-blind-open-session.tsx'), 'utf8');
  assert.match(session, /researchContext:\{[^\n]*recordingId:context\?\.recordingId,ownDownvoteSkips:context\?\.ownDownvoteSkips,/);
  const runs = fs.readFileSync(path.join(root, 'site/app/api/listening-runs/route.ts'), 'utf8');
  assert.match(runs, /if \(Number\.isInteger\(context\.ownDownvoteSkips\) && Number\(context\.ownDownvoteSkips\) >= 0 && Number\(context\.ownDownvoteSkips\) <= 10000\) cleanContext\.ownDownvoteSkips = context\.ownDownvoteSkips;/);
  // Kept even when song details are not shared: the count names no song.
  // Picked or random goes with the run too, kept with or without song details. The fixed-song protocol ignores picks.
  assert.match(engine, /songChoice: requestedUrl && !fixedReferenceProtocol \? "picked" : "random"/);
  assert.match(engine, /choice === "random" \? "random" : "picked"/);
  assert.match(session, /researchContext:\{[^\n]*songChoice:context\?\.songChoice,/);
  assert.ok(runs.indexOf('cleanContext.songChoice = context.songChoice') < runs.indexOf('if (!shareSong) for (const key of'));
  const clean = runs.indexOf('cleanContext.ownDownvoteSkips = context.ownDownvoteSkips'), strip = runs.indexOf('if (!shareSong) for (const key of');
  assert.ok(clean > 0 && strip > 0 && !runs.slice(strip, runs.indexOf('\n', strip)).includes('ownDownvoteSkips'));
  const privacy = fs.readFileSync(path.join(root, 'site/app/privacy/page.tsx'), 'utf8');
  assert.match(privacy, /When your own song downvotes take Listening Pool songs out of your song list, the comparison records how many were taken out, not which ones\./);
  const deck = fs.readFileSync(path.join(root, 'site/components/listen/listen-deck.tsx'), 'utf8');
  assert.match(deck, /className="yy-song-vote" role="group" aria-label="Vote on this song"/);
  assert.match(deck, /aria-label="Upvote this song"[^\n]*aria-pressed=\{myVote === "keep"\}[^\n]*<ThumbsUp /);
  assert.match(deck, /aria-label="Downvote this song"[^\n]*aria-pressed=\{myVote === "pass"\}[^\n]*<ThumbsDown /);
  assert.doesNotMatch(deck, /[▲▼]/);
  // Every mode shares one player frame: Play and the song, then time, volume and More, the waveform, and its tools with zoom at the end.
  const frame = fs.readFileSync(path.join(root, 'site/components/listen/player-frame.tsx'), 'utf8');
  assert.match(frame, /className="yy-deck-lead">\{lead\}\{votes\}<[\s\S]*?yy-deck-time[\s\S]*?aria-label="Volume"[\s\S]*?yy-deck-options[\s\S]*?className="yy-wave">[\s\S]*?className="yy-deck-passage">[\s\S]*?className="yy-wave-zoom" role="group" aria-label="Waveform zoom">[\s\S]*?aria-label="Zoom waveform out"[\s\S]*?aria-label="Zoom waveform in"/);
  assert.match(deck, /<PlayerFrame /, 'Personal, Blind and Open use the shared frame');
  assert.match(fs.readFileSync(path.join(root, 'site/app/eq-compare/page.tsx'), 'utf8'), /<PlayerFrame /, 'Compare EQs uses the shared frame');
  assert.doesNotMatch(deck, /Waveform zoom|aria-label="Zoom/, 'zoom has one place, in the frame');
  const css = fs.readFileSync(path.join(root, 'site/components/listen/listen.css'), 'utf8');
  assert.match(css, /\.yy-wave-zoom \{[^}]*margin-inline-start: auto/, 'zoom stays at the end of its row whether or not a mode has passage tools');
}
// Compare entire shuffled sequences, rather than only observed frequencies.
const seeded = seed => () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
const scenarios=[{},Object.fromEntries(tracks.map(t=>[t.url,{keep:1000,pass:0}])),Object.fromEntries(tracks.map(t=>[t.url,{keep:0,pass:1000}]))];
for(let seed=1;seed<=100;seed++) {
 const baseline=musicRotation(tracks,{},seeded(seed)).map(t=>t.url);
 for(const scenario of scenarios) assert.deepEqual(musicRotation(tracks,scenario,seeded(seed)).map(t=>t.url),baseline);
}
const seen=new Set(), appearances=new Map();
for(let seed=1;seed<=1000;seed++) {
 const cycle=musicRotation(tracks,{},seeded(seed));
 assert.equal(new Set(cycle.map(t=>t.songFamily || t.url)).size,201);
 for(const t of cycle){seen.add(t.url); appearances.set(t.url,(appearances.get(t.url)||0)+1)}
}
assert.equal(seen.size,208);
for(const track of tracks) {
 const siblings=tracks.filter(t=>(t.songFamily||t.url)===(track.songFamily||track.url)).length;
 assert(siblings===1 ? appearances.get(track.url)===1000 : appearances.get(track.url)>400 && appearances.get(track.url)<600);
}
// Exercise the real endpoint with an isolated account store. No production writes.
let user = { userId: 'listener', email: 'private@example.test', displayName: 'Private listener' };
let rows = [{ userId: 'other', trackUrl: tracks[0].url, choice: 'keep' }, { userId: 'other', trackUrl: tracks[0].url, choice: 'keep' }, { userId: 'listener', trackUrl: tracks[0].url, choice: 'pass' }, { userId: 'hidden', trackUrl: 'unknown', choice: 'keep' }];
const db = {
  batch: async commands => Promise.all(commands),
  select: () => ({ from: async () => rows }),
  insert: () => ({ values: value => ({ onConflictDoUpdate: async () => { rows = rows.filter(r => !(r.userId === value.userId && r.trackUrl === value.trackUrl)); rows.push(value); } }) }),
  delete: table => ({ where: async test => { if(table === musicTable) rows = rows.filter(r => !test(r)); } }),
};
const musicTable={userId:'userId',trackUrl:'trackUrl',choice:'choice'};
const requestInput=load('site/lib/request-json.ts');
const adminPolicy=load('site/lib/admin-contributions.ts',{'@/lib/request-json':requestInput});
const endpoint = load('site/app/api/music-votes/route.ts', {
  '@/lib/admin-contributions':adminPolicy,
  'drizzle-orm': { and: (...args) => row => args.every(test=>test(row)), eq: (key,value) => row => row[key] === value },
  '@/app/chatgpt-auth': { getChatGPTUser: async () => user },
  '@/lib/submission-ownership': {submissionContext:async()=>({subjectId:user.userId,record:()=>Promise.resolve()})},
  '@/db': { getDb: () => db }, '@/db/schema': { musicVotes: musicTable, submissionOwners: {} },
  '@/lib/music-catalog': { musicCandidates: tracks },
  '@/lib/request-json': { readJsonObject: request => request.json(), requestInputResponse: requestInput.requestInputResponse },
});
const request = (choice,trackUrl = tracks[0].url) => new Request('http://localhost/api/music-votes', { method: 'POST', body: JSON.stringify({ trackUrl, choice }) });
(async () => {
  let response = await endpoint.GET();
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  let result = await response.json();
  assert.deepEqual(result.byTrack[tracks[0].url], { keep: 1, pass: 1 });
  assert.equal(result.mine[tracks[0].url], 'pass');
  assert(!JSON.stringify(result).includes('private@example.test'));
  assert(!JSON.stringify(result).includes('other'));
  assert.equal(musicCommunityRank(tracks,result.byTrack,tracks[0].url).position,1);
  result = await (await endpoint.POST(request('keep'))).json();
  assert.deepEqual(result.byTrack[tracks[0].url], { keep: 2, pass: 0 });
  result = await (await endpoint.POST(request(null))).json();
  assert.deepEqual(result.byTrack[tracks[0].url], { keep: 1, pass: 0 });
  assert.equal(result.mine[tracks[0].url], undefined);
  // Every recording version accepts both directions and undo, with one rating per account.
  rows=[];
  for(const track of tracks) {
    let r=await endpoint.POST(request('keep',track.url)); assert.equal(r.status,200);
    let data=await r.json(); assert.deepEqual(data.byTrack[track.url],{keep:1,pass:0});
    data=await (await endpoint.POST(request('pass',track.url))).json(); assert.deepEqual(data.byTrack[track.url],{keep:0,pass:1});
    data=await (await endpoint.POST(request(null,track.url))).json(); assert.equal(data.byTrack[track.url],undefined);
  }
  const masters=tracks.filter(t=>t.songFamily==='jmhbm-dreams');
  rows=Array.from({length:49},(_,i)=>({userId:'listener-'+i,trackUrl:masters[0].url,choice:'pass'}));
  rows.push({...rows[0]});
  let boundary=await (await endpoint.GET()).json();
  assert.equal(musicReview(boundary.byTrack[masters[0].url]).total,49);
  assert.equal(musicReview(boundary.byTrack[masters[0].url]).flagged,false);
  rows.push({userId:'listener-50',trackUrl:masters[0].url,choice:'pass'});
  boundary=await (await endpoint.GET()).json();
  assert.equal(musicReview(boundary.byTrack[masters[0].url]).flagged,true);
  assert.equal(musicReview(boundary.byTrack[masters[1].url]).flagged,false);
  const beforeAdmin=JSON.stringify(rows);user={userId:'owner',email:'',displayName:'Owner'};
  assert.equal((await endpoint.POST(request('keep'))).status,403);
  assert.equal(JSON.stringify(rows),beforeAdmin);
  rows.push({userId:'owner',trackUrl:tracks[0].url,choice:'keep'});
  const adminSnapshot=await (await endpoint.GET()).json();
  assert.equal(adminSnapshot.byTrack[tracks[0].url],undefined);
  assert.equal(adminSnapshot.testOnly,true);
  assert.deepEqual(adminSnapshot.mine,{});
  user = null;
  assert.equal((await endpoint.POST(request('keep'))).status, 401);
  assert.deepEqual((await (await endpoint.GET()).json()).mine, {});
  console.log('Listening pool passed: all 208 versions vote/replace/undo; 201 families per cycle; 100 exact seeded vote-invariance comparisons; 1000-cycle coverage of every version; 49/50 distinct-account review boundary, independent masters, privacy and signed-out rejection.');
})().catch(error => { console.error(error); process.exitCode = 1; });

const scores = {early:{keep:2,pass:0}, established:{keep:70,pass:30}, allDown:{keep:0,pass:18}};
assert.ok(Math.abs(musicRankScore(scores.early) - 0.34237) < 0.00001);
assert.ok(Math.abs(musicRankScore(scores.established) - 0.60415) < 0.00001);
assert.equal(musicRankScore(scores.allDown),0);
assert.equal(musicRankScore({keep:0,pass:0}),0);
const mixed = ['early','unratedZ','unratedA','allDown','established'].map(url=>({url}));
assert.deepEqual(Array.from(rankMusic(mixed,scores), t=>t.url),['established','early','allDown','unratedZ','unratedA']);
assert.equal(musicCommunityRank(mixed,scores,'established').position,1);
assert.equal(musicCommunityRank(mixed,scores,'early').total,3);
assert.equal(musicCommunityRank(mixed,scores,'unratedA'),null);
assert.equal(mixed[0].url,'early');
console.log('PASS Wilson lower bounds, early votes, negative-only results, unranked order and immutable input.');
