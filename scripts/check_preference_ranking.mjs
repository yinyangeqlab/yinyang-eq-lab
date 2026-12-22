import assert from 'node:assert/strict';
import {fitPreferenceScores,rankPreferences} from '../site/lib/preference-ranking.ts';
const targets=['a','b','c'].map(id=>({id,name:id,creator:'Test'}));
const vote=(id,voterId='one',winnerId='a',loserId='b',extra={})=>({id:String(id),voterId,winnerId,loserId,...extra});
const get=(r,id='a')=>r.rows.find(t=>t.id===id);
const one=rankPreferences(targets,[vote(0)]);
const repeated=rankPreferences(targets,Array.from({length:1000},(_,i)=>vote(i)));
assert.equal(repeated.voteCount,1000);
assert.equal(repeated.participantGroups,1);
assert.ok(Math.abs(get(one).rating-get(repeated).rating)<1e-7);
assert.ok(Math.abs(get(one).sd-get(repeated).sd)<1e-7,'Repeating the same answer cannot manufacture model certainty');
const reversed=rankPreferences(targets,[vote(0),vote(1,'one','b','a')]);
assert.ok(Math.abs(get(reversed).rating-1500)<1e-7);
const withTie=rankPreferences(targets,[vote(0),vote(1,'one','a','b',{result:'tie'})]);
assert.equal(get(withTie).ties,1);assert.equal(get(withTie).comparisons,2);
assert.ok(get(withTie).rating>1500&&get(withTie).rating<get(one).rating,'A tie actually moderates the preference');
const duplicate=rankPreferences(targets,[vote(0),vote(0)]);
assert.deepEqual(duplicate,one);
assert.deepEqual(rankPreferences(targets,[vote(0),vote(1,'one','a','a')]),one,'Identical-target diagnostics add no preference evidence');
const across=rankPreferences(targets,[vote(0),vote(1,'one','a','c'),vote(2,'one','b','c')]);
assert.ok(Math.abs(across.rows.reduce((n,r)=>n+r.effectiveComparisons,0)/2-1)<1e-8,'One participant has bounded total weight across ALL pairs');
const independent=rankPreferences(targets,Array.from({length:100},(_,i)=>vote(i,'account:'+i)));
assert.ok(get(independent).sd<get(one).sd);
assert.ok(get(independent).rating>get(one).rating);
assert.deepEqual(rankPreferences(targets,[vote(0,'one','a','b',{reliabilityWeight:.001})]),rankPreferences(targets,[vote(0,'one','a','b',{reliabilityWeight:1})]),'Diagnostic checks do not weight preferences');
// Balanced two-target cohorts recover a moderate preference instead of converting repeats to people.
const sixty=rankPreferences(targets,Array.from({length:100},(_,i)=>vote(i,'person:'+i,i<60?'a':'b',i<60?'b':'a')));
const difference=get(sixty,'a').rating-get(sixty,'b').rating;
const probability=1/(1+10**(-difference/400));assert.ok(probability>.57&&probability<.61);
const tiesOnly=rankPreferences(targets,Array.from({length:20},(_,i)=>vote(i,'person:'+i,'a','b',{result:'tie'})));
assert.equal(get(tiesOnly).rating,1500);assert.equal(get(tiesOnly).ties,20);
for(const r of [one,repeated,reversed,withTie,across,independent,sixty,tiesOnly])for(const row of r.rows){for(const key of ['rating','sd','lower','upper'])assert.ok(Number.isFinite(row[key]));assert.ok(row.sd>0&&row.sd<=350.00001);}
const ordered=rankPreferences(targets,[vote(0),vote(1,'two','a','c'),vote(2,'three','b','c')]);
const reorder=rankPreferences(targets,[vote(2,'three','b','c'),vote(0),vote(1,'two','a','c')]);
for(const row of ordered.rows)assert.ok(Math.abs(row.rating-get(reorder,row.id).rating)<1e-6);
console.log('Ranking checks passed: genuine repeats/reversals, ties, participant-wide influence bound, independent groups, duplicate rejection, check-weight independence, moderate known preference, finite sparse estimates, and order invariance. These are model checks, not population-coverage validation.');

// Comparison groups and places (handoff 2026-12-11, phase 2). Places hold only within targets linked by observed comparisons.
{
  const four=['A','B','C','D','E'].map(id=>({id,name:id,creator:'Test'}));
  const v=(id,voterId,winnerId,loserId,extra={})=>({id,voterId,winnerId,loserId,...extra});
  const at=(r,id)=>r.rows.find(row=>row.id===id);
  const places=r=>Object.fromEntries(r.rows.map(row=>[row.id,[row.component,row.componentPlace]]));
  // The audit example: A beats B and C beats D, with nothing connecting the pairs.
  const split=rankPreferences(four,[v('1','p','A','B'),v('2','q','C','D')]);
  assert.equal(split.components,2);assert.equal(split.connected,false);
  assert.deepEqual(places(split),{A:['A',1],B:['A',2],C:['C',1],D:['C',2]},'Two separate groups, each ranked 1 and 2; never four numbered places');
  assert.ok(!split.rows.some(row=>row.id==='E'),'An unobserved target stays unranked');
  assert.equal(at(split,'A').componentSize,2);assert.equal(at(split,'A').componentPairs,1);assert.equal(at(split,'A').componentPossiblePairs,1);assert.equal(at(split,'A').componentGroups,1);
  assert.match(split.placeRule,/round to the same whole number/);
  // A bridge joins them.
  const bridged=rankPreferences(four,[v('1','p','A','B'),v('2','q','C','D'),v('3','r','B','C')]);
  assert.equal(bridged.components,1);assert.equal(bridged.connected,true);
  assert.deepEqual(bridged.rows.map(row=>row.componentPlace),[1,2,3,4]);assert.equal(at(bridged,'A').componentPossiblePairs,6);assert.equal(at(bridged,'A').componentPairs,3);assert.equal(at(bridged,'A').componentGroups,3);
  // A tie is observed evidence and connects too.
  assert.equal(rankPreferences(four,[v('1','p','A','B'),v('2','q','C','D'),v('3','r','B','C',{result:'tie'})]).components,1,'Observed ties connect groups');
  // Self-pairs and duplicate IDs add no edge.
  assert.equal(rankPreferences(four,[v('1','p','A','B'),v('2','q','C','D'),v('3','r','B','B'),v('2','r','B','C')]).components,2,'Self-pairs and duplicate vote IDs never bridge groups');
  // Votes for a target outside the ranked set add no edge.
  assert.equal(rankPreferences(four.slice(0,4),[v('1','p','A','B'),v('2','q','C','D'),v('3','r','B','E')]).components,2,'Excluded targets never bridge groups');
  // Removing the bridge (filtering, moderation or deletion all remove the observation) splits again.
  assert.deepEqual(places(rankPreferences(four,[v('1','p','A','B'),v('2','q','C','D')])),places(split));
  // A connected symmetric cycle: every target ties on score and shares first place.
  const cycle=rankPreferences(four,[v('1','p','A','B'),v('2','q','B','C'),v('3','r','C','A')]);
  assert.equal(cycle.components,1);assert.deepEqual(cycle.rows.map(row=>row.componentPlace),[1,1,1]);
  assert.deepEqual(cycle.rows.map(row=>row.id),['A','B','C'],'Equal places list by stable ID only');
  // Equal scores share a place; the next place skips.
  const equal=rankPreferences(four,[v('1','p','A','C'),v('2','q','B','C')]);
  assert.equal(Math.round(at(equal,'A').rating),Math.round(at(equal,'B').rating));
  assert.deepEqual([at(equal,'A').componentPlace,at(equal,'B').componentPlace,at(equal,'C').componentPlace],[1,1,3]);
  // Repeat weighting is unchanged: repeats neither change groups nor a participant's total influence.
  const repeats=rankPreferences(four,[...Array.from({length:50},(_,i)=>v('r'+i,'p','A','B')),v('x','q','C','D')]);
  assert.deepEqual(places(repeats),places(split));
  assert.ok(Math.abs(at(repeats,'A').rating-at(split,'A').rating)<1e-7,'One global fit: groups never get separate refits');
  assert.ok(Math.abs(repeats.rows.reduce((n,r)=>n+r.effectiveComparisons,0)/2-2)<1e-8,'Two participants, two units of influence');
  // Scores are identical to the fit without groups: adding a disconnected group cannot move another group's scores beyond the prior's coupling (none).
  const alone=rankPreferences(four,[v('1','p','A','B')]);
  assert.ok(Math.abs(at(alone,'A').rating-at(split,'A').rating)<1e-7&&Math.abs(at(alone,'A').sd-at(split,'A').sd)<1e-7,'A separate group leaves this group unchanged');
  console.log('PASS comparison groups: separate groups ranked 1 and 2, bridges and ties join, removal splits, cycles and equal scores share places, unobserved targets unranked, one global fit.');
}

// Reference from the full dense solver, with leading zeros, fill-in,
// reversed pairs and a tie. Check the full inverse's diagonal as well.
{
  const observations = [[0,2,1],[4,1,0],[2,3,.5],[1,0,1],[3,1,.25]]
    .map(([a,b,score]) => ({a,b,score,weight:1}));
  const expected = [
    [1531.3526348877028, 245.53688954076546],
    [1723.7816242574074, 234.87975542652728],
    [1378.1300294855482, 243.1265033215933],
    [1463.1253188564742, 247.49705094125557],
    [1403.6103925128673, 297.677890296839],
  ];
  const fit = fitPreferenceScores(expected.length, observations);
  for (const [i,[rating,sd]] of expected.entries()) {
    assert.ok(Math.abs(fit[i].rating-rating)<1e-7 && Math.abs(fit[i].sd-sd)<1e-7);
  }
}
