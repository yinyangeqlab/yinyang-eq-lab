import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import ts from "typescript";
import { pageSource } from './checks/page-source.mjs';
import { saveSentRow } from '../site/lib/account-sync.mjs';
import { moveMissingRowsLocked } from '../site/lib/account-sync-cache.mjs';

// Execute the shipped handlers with controlled API responses, without writing votes
// to production or depending on a browser's audio hardware.
const source = pageSource(new URL("../site/app/shootout/page.tsx", import.meta.url));
const ast = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const handlers = new Map();
let finishVisibility;
function visit(node) {
  if (ts.isFunctionDeclaration(node) && node.name) handlers.set(node.name.text, node.getText(ast));
  if (ts.isJsxExpression(node) && node.getText(ast).includes("Finish &amp; see results")) {
    // Extract the condition actually guarding the results button.
    const expression = node.expression;
    if (expression && ts.isBinaryExpression(expression)) finishVisibility = expression.left.getText(ast);
  }
  if(ts.isVariableDeclaration(node)&&node.initializer&&ts.isCallExpression(node.initializer)&&node.initializer.expression.getText(ast)==='useCallback'){const callback=node.initializer.arguments[0];handlers.set(node.name.getText(ast),'const '+node.name.getText(ast)+'='+callback.getText(ast)+';');}ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(finishVisibility, "Results button must exist");
const code = ts.transpileModule(["sendComparison", "vote", "saveTrial", "finishBlindTest", "resetFeedback"].map(name => handlers.get(name)).join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
function harness({ mode = "blind", voteStatus = 200, runStatus = 201, failure,passageRequired=true,sharedAdmin=false } = {}) {
  const stored = new Map();
  const calls = [];
  const state = {
    sourceCurves: {ready: true}, levelMatchPassage: false,
    setResearchComparisonId:value=>{state.researchComparisonId=value;},setSelectedChoice:value=>{state.selectedChoice=value;},openFeedbackIdRef:{current:"old"},setFeedbackNonce(){},setDescribeOpen(){},sharedAdmin,saveAdminTestRecord(){},passageRequired,pair: ["a", "b"], busy: false, revealed: false, sessionExpired: false, sessionFinished: false,
    trialId: "trial", testMode: mode, headphoneType: "ie", sessionId: "session", trials: [],
    selectedMeasurement: { points: [[20, 0], [20000, 0]] },
    allTargets: [{ id: "a", name: "Alpha", status: "approved", points: [[20, 1]] }, { id: "b", name: "Beta", status: "approved", points: [[20, 2]] }],
    requireMeasurement: () => true, touchBlind() {}, browserVoterId: () => "voter", openFeedbackId: () => "feedback",
    canTest:true, keepLocal:false, setReviewVoteData:value=>{state.reviewVoteData=value;}, submissionsEnabled: true, openFeedbackId: () => "local-open-id", VOTE_DATA_NOTICE_VERSION: "test", crypto: webcrypto,
    AbortSignal, saveSentRow, moveMissingRowsLocked,
    curveVersion:async points=>JSON.stringify(points),
    fitAutoEq: (_measurement, points) => ({ filters: [{ hz: 100, q: 1, gain: points[0][1] }], rms: 1, preamp: -1 }),
    musicPanelRef: { current: { heard: () => [6, 6], snapshot:()=>({overlapSeconds:6}), isHashing: () => false, finish: () => ({ heardA: 6, heardB: 6, intervals: [] }), stop() {} } },
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) },
    setTrials: update => { state.trials = typeof update === "function" ? update(state.trials) : update; },
    setRevealed: value => { state.revealed = value; }, setBusy: value => { state.busy = value; },
    setMessage: value => { state.message = value; }, setSendAgain: value => { state.sendAgain = typeof value === "function" ? value() : value; }, setSessionFinished: value => { state.sessionFinished = value; },
    setPair: value => { state.pair = value; }, setTab: value => { state.tab = value; }, refresh: async () => {},
    fetch: async (url, request) => {
      calls.push(url);
      // The answer must already be visible and stored while either write is pending.
      assert.equal(state.revealed, true);
      assert.equal(state.trials.length, 1);
      if (failure === url) throw new Error("Offline");
      const status = url === "/api/votes" ? voteStatus : runStatus;
      return { ok: status < 400, status, json: async () => {
        if (failure === "json" && url === "/api/votes") throw new SyntaxError("Invalid JSON");
        if (url === "/api/listening-runs" && status === 201) {
          const body = JSON.parse(request.body);
          assert.equal(body.rankFreeListening,!passageRequired && mode!=="open");
          return { countedInFreeListening:body.rankFreeListening };
        }
        return { error: status === 429 ? "Submission limit reached. Please try again later." : "Submission failed." };
      } };
    },
  };
  Object.defineProperty(state, "playbackTargets", {get: () => state.allTargets});
  const context = vm.createContext(state);
  vm.runInContext(code, context);
  return { state, context, stored, calls };
}
for (const mode of ["blind", "bring"]) {
  for (const scenario of [{}, { voteStatus: 429 }, { voteStatus: 409 }, { voteStatus: 500 }, { failure: "/api/votes" }, { failure: "json" }, { runStatus: 500, voteStatus: 409 }, { failure: "/api/listening-runs" }]) {
    const { state, context, stored } = harness({ mode, ...scenario });
    await vm.runInContext("vote(0)", context);
    assert.equal(state.selectedChoice, 0, "The completed answer stays selected even if submission fails");
    assert.equal(state.revealed, true, JSON.stringify(scenario));
    assert.equal(state.busy, false);
    assert.equal(state.trials[0].researchRecorded,!scenario.runStatus&&!scenario.failure?.includes("listening-runs"),"Research-save status is independent of ranked-vote success");
    assert.equal(state.trials.length, 1, "A completed answer must be saved exactly once");
    assert.equal(state.trials[0].recorded, Object.keys(scenario).length === 0);
    assert.equal(JSON.parse(stored.get("target-lab-trials")).length, 1);
    assert.equal(state.trials[0].sessionId, "session");
    if (Object.keys(scenario).length) assert.match(state.message, /saved to My results/);
  }
}
// One of the two answers is missing or a server error. The same request goes out once more, and the server's records decide what counts.
for (const [label, answers, sent, counted, message] of [
  ["lost answer to the record", ["lost", 201, 200], "run run vote", true, /counted toward the leaderboard/],
  ["record saved, its repeat refused by a server error", ["lost", 500, 200], "run run vote", true, /counted toward the leaderboard/],
  ["record never saved", [500, 500, "no record"], "run run vote", false, /may not have been counted yet/],
  ["record not confirmed, vote refused for good", ["lost", 500, 404], "run run vote", false, /Public ranking unchanged: Refused\./],
  ["maintenance", [201, 503, 503], "run vote vote", false, /Refused\. Your choice may not have been counted yet\. Send it again later\./],
  ["no answer at all", ["lost", "lost"], "run run", false, /may not have been counted yet/],
  ["lost answer to the vote", [201, "lost", "used"], "run vote vote", true, /counted toward the leaderboard/],
  ["vote refused the first time", [201, "used"], "run vote", false, /Public ranking unchanged/],
  ["vote never confirmed", [201, "lost", "lost"], "run vote vote", false, /may not have been counted yet/],
  ["limit reached for the record", [429], "run", false, /Research submission failed/],
  ["limit reached for the vote", [201, 429], "run vote", false, /Public ranking unchanged/],
]) {
  const { state, context } = harness(), requests = [], plan = [...answers];
  state.fetch = async (url, request) => {
    assert.ok(request.signal instanceof AbortSignal, `${label}: a request has a time limit`);
    requests.push([url === "/api/votes" ? "vote" : "run", request.body]);
    if (url === "/api/listening-runs") assert.equal(state.trials[0].sent, true, `${label}: the result says that it is on its way`);
    const answer = plan.shift();
    if (answer === "lost") throw new TypeError("Failed to fetch");
    const status = typeof answer === "string" ? 409 : answer;
    return { ok: status < 400, status, json: async () => ({ error: answer === "used" ? "This trial has already been submitted." : answer === "no record" ? "A matching completed listening record is required before a ranked vote." : "Refused." }) };
  };
  await vm.runInContext("vote(0)", context);
  assert.equal(requests.map(([kind]) => kind).join(" "), sent, label);
  for (const kind of ["run", "vote"]) assert.ok(new Set(requests.filter(row => row[0] === kind).map(row => row[1])).size <= 1, `${label}: a repeat is the same request`);
  assert.equal(state.trials.length, 1, label);
  assert.equal(state.trials[0].recorded, counted, label);
  // Sync asks the listener about a result that may have arrived. A refused one never did, and a confirmed one is known.
  const confirmed = counted || answers.slice(0, 2).includes(201), refused = answers[0] === 429;
  assert.equal(!!state.trials[0].sent, !confirmed && !refused, `${label}: only an unanswered result stays marked as sent`);
  assert.equal(state.busy, false, `${label}: Next pair can be used`);
  assert.match(state.message, message, label);
  // The listener can send it again exactly when the page says that it may not have been counted. Then the server answers.
  assert.equal(!!state.sendAgain, /may not have been counted yet/.test(state.message), `${label}: Send again`);
  if (!state.sendAgain) continue;
  const recordKnown = answers[0] === 201; requests.length = 0;
  plan.push(...recordKnown ? ["used"] : [201, 200]);
  await state.sendAgain();
  assert.equal(requests.map(([kind]) => kind).join(" "), recordKnown ? "vote" : "run vote", `${label}: sent again`);
  assert.equal(state.sendAgain, null, label);
  assert.equal(state.trials.length, 1, `${label}: still one result`);
  assert.equal(state.trials[0].recorded, true, label);
  assert.equal(state.busy, false, label);
  assert.match(state.message, /counted toward the leaderboard/, label);
}
// The same pair was answered in another window: this choice was never counted, also after it was sent again.
{
  const { state, context } = harness(), plan = [500, 500, "no record", 201, "used"];
  state.fetch = async () => { const answer = plan.shift(), status = typeof answer === "string" ? 409 : answer; return { ok: status < 400, status, json: async () => ({ error: answer === "used" ? "This trial has already been submitted." : answer === "no record" ? "A matching completed listening record is required before a ranked vote." : "Refused." }) }; };
  await vm.runInContext("vote(0)", context); await state.sendAgain();
  assert.equal(plan.length, 0); assert.equal(state.trials[0].recorded, false, "The vote from the other window is not taken for this one");
  assert.match(state.message, /Public ranking unchanged/); assert.equal(state.sendAgain, null);
}
// A result that was deleted before it was sent again stays deleted, on the page and in the browser.
{
  const { state, context, stored } = harness(), plan = [201, "lost", "lost", 200];
  state.fetch = async () => { const answer = plan.shift(); if (answer === "lost") throw new TypeError("Failed to fetch"); return { ok: true, status: answer, json: async () => ({}) }; };
  await vm.runInContext("vote(0)", context); state.trials = []; stored.set("target-lab-trials", "[]"); await state.sendAgain();
  assert.match(state.message, /counted toward the leaderboard/); assert.equal(state.trials.length, 0); assert.equal(stored.get("target-lab-trials"), "[]");
}
// One that Sync set aside meanwhile, because the server did not have it yet, goes back into the list when the server confirms it.
{
  const { state, context, stored } = harness(), plan = [201, "lost", "lost", 200];
  state.fetch = async () => { const answer = plan.shift(); if (answer === "lost") throw new TypeError("Failed to fetch"); return { ok: true, status: answer, json: async () => ({}) }; };
  await vm.runInContext("vote(0)", context);
  const waiting = JSON.parse(stored.get("target-lab-trials")); stored.set("target-lab-trials", "[]");
  stored.set("yinyang-sync-waiting-v1", JSON.stringify({ trials: waiting, reviews: [{ recordId: waiting[0].id }] }));
  await state.sendAgain();
  assert.deepEqual([stored.has("yinyang-sync-waiting-v1"), JSON.parse(stored.get("target-lab-browser-reviews"))], [false, [{ recordId: waiting[0].id }]]);
  assert.deepEqual(JSON.parse(stored.get("target-lab-trials")).map(row => [row.id, row.recorded]), [[waiting[0].id, true]]);
}
// Next pair does not wait for the refreshed target list.
for (const choice of [0, 2]) {
  const waiting = harness(); let quiet;
  waiting.state.refresh = value => { quiet = value; return new Promise(() => {}); };
  await vm.runInContext(`vote(${choice})`, waiting.context);
  assert.equal(quiet, true, "A failed refresh keeps the message about the choice");
  assert.equal(waiting.state.busy, false);
}
// Reproduce a seventh result after six ranked submissions, and finishing from
// the next unanswered pairing. Previous trials must remain in the same session.
const seventh = harness({ voteStatus: 429 });
const previous = Array.from({ length: 6 }, (_, index) => ({ id: `old-${index}`, sessionId: "session", recorded: true, mode: "blind", pair: ["other-a", "other-b"] }));
seventh.state.trials = previous;
seventh.state.fetch = async url => ({ ok: url !== "/api/votes", status: url !== "/api/votes" ? 201 : 429, json: async () => ({ error: "Submission limit reached." }) });
await vm.runInContext("vote(1)", seventh.context);
assert.equal(seventh.state.trials.length, 7);
assert.equal(seventh.state.revealed, true);
assert.equal(seventh.state.trials[6].recorded, false);
seventh.state.sessionTrials = seventh.state.trials;
seventh.state.revealed = false;
assert.equal(vm.runInContext(finishVisibility, seventh.context), true, "Results stay available on the next pairing");
vm.runInContext("finishBlindTest()", seventh.context);
assert.equal(seventh.state.sessionFinished, true);
assert.equal(seventh.state.pair, null);
for (const choice of [0, 1, 2]) {
  const { state, context } = harness(), answer = state.fetch, sent = new Map();
  state.fetch = (url, request) => { sent.set(url, JSON.parse(request.body)); return answer(url, request); };
  await vm.runInContext(`vote(${choice})`, context);
  assert.equal(state.revealed, true);
  assert.equal(state.trials[0].result, ["a", "b", "tie"][choice]);
  // Each side keeps its own target in the listening record, in the vote and in the saved result.
  const run = sent.get("/api/listening-runs"), ranked = sent.get("/api/votes"), kept = state.trials[0];
  assert.deepEqual([run.targetAId, run.targetBId, run.targetAName, run.targetBName, run.result], ["a", "b", "Alpha", "Beta", ["a", "b", "tie"][choice]]);
  assert.deepEqual(ranked && [ranked.winnerId, ranked.loserId], [["a", "b"], ["b", "a"], undefined][choice]);
  assert.deepEqual([[...kept.pairNames], kept.winnerName, kept.loserName], [["Alpha", "Beta"], ["Alpha", "Beta", "Tie"][choice], ["Beta", "Alpha", ""][choice]]);
}
const repeat = harness();
repeat.state.trials = [{ id: 'earlier', mode: 'blind', pair: ['a','b'], recorded: true, winnerId: 'a' }];
const repeatCalls = [];
repeat.state.fetch = async url => { repeatCalls.push(url); return { ok: true, json: async () => ({ok:true}) }; };
await vm.runInContext('vote(1)', repeat.context);
assert.ok(repeatCalls.includes('/api/votes'), 'A changed preference on a repeated pair must reach the ranking API');
assert.equal(repeat.state.trials.length, 2);
assert.equal(repeat.state.trials[1].recorded, true);
assert.equal(repeat.state.trials[1].winnerId, 'b');
const locked = harness();
locked.state.musicPanelRef.current.heard = () => [4, 6];
await vm.runInContext("vote(0)", locked.context);
assert.equal(locked.state.revealed, false, "Listening requirement remains enforced");
assert.equal(locked.state.trials.length, 0);
console.log("Blind completion verified: seventh-vote rate limit, failed and lost writes, A/B/tie reveals, single saved answer, listening gate, and results on the next pairing.");

const archived = harness();
archived.stored.set("target-lab-trials", JSON.stringify([{id:"archived",recorded:false}]));
vm.runInContext('saveTrial({id:"new",recorded:false})', archived.context);
assert.deepEqual(JSON.parse(archived.stored.get("target-lab-trials")).map(row=>row.id), ["archived","new"]);
console.log("New trial saves preserve archived browser records for restoration.");

for (const mode of ["blind", "open"]) {
  const full = harness({ mode });
  Object.assign(full.state, { STORAGE_PROBLEM: "Storage problem", setStorageProblem: value => { full.state.storageProblem = value; } });
  full.state.localStorage.setItem = () => { throw new Error("Quota exceeded"); };
  await vm.runInContext("vote(0)", full.context);
  assert.equal(full.state.revealed, true, `${mode}: the result is shown with full storage`);
  assert.equal(full.state.trials.length, 1, `${mode}: the result stays on the page`);
  assert.equal(full.calls.length, 2, `${mode}: the choice is still sent`);
  assert.equal(full.state.storageProblem, "Storage problem", `${mode}: the listener is told`);
  assert.match(full.state.message, /this page only/);
  assert.doesNotMatch(full.state.message, /My results/, "Nothing claims a copy that was not kept");
}
console.log("Full browser storage keeps the result on the page and says so.");

const practice = harness({mode:"open"}); practice.state.canTest = false;
await vm.runInContext('vote(0)',practice.context);
assert.equal(practice.calls.length,0,"Paused local comparisons must not make server submissions");
assert.equal(practice.state.trials.length,0,"Unagreed users cannot use local-only comparison");
assert.equal(practice.state.reviewVoteData,true);

for (const mode of ["blind", "bring", "open"]) {
  const kept = harness({ mode }); kept.state.keepLocal = true; kept.state.submissionsEnabled = false; kept.state.trialId = null;
  await vm.runInContext("vote(0)", kept.context);
  assert.equal(kept.calls.length, 0, `${mode}: someone who chose not to share sends nothing`);
  assert.equal(kept.state.trials.length, 1, `${mode}: their vote is kept in the browser`);
  assert.equal(kept.state.revealed, true);
  assert.match(kept.state.message, /this browser only/);
}
console.log("Votes stay in the browser, unsent, for listeners who chose not to share.");

const privateOpen=harness({mode:"open"});privateOpen.state.allTargets[1].status="private";
await vm.runInContext("vote(0)",privateOpen.context);
assert.equal(privateOpen.state.trials.length,1);assert.equal(privateOpen.state.revealed,true);
assert.equal(privateOpen.calls.length,0,"Private-target Open choices never make a network submission");
assert.match(privateOpen.state.message,/only to My results/);
console.log("Private-target Open comparison remains local without a research API call.");

for(const mode of ["blind","bring","open"]){for(const seconds of [0,6]){const free=harness({mode,passageRequired:false});free.state.musicPanelRef.current.heard=()=>[seconds,seconds];free.state.musicPanelRef.current.snapshot=()=>({overlapSeconds:seconds});free.state.musicPanelRef.current.finish=()=>({heardA:seconds,heardB:seconds,overlapSeconds:seconds,intervals:[]});free.state.trialId=null;await vm.runInContext("vote(0)",free.context);assert.deepEqual(free.calls,["/api/listening-runs"],"consented unchecked comparisons save research without a ranked vote");assert.equal(free.state.trials.length,1);assert.equal(free.state.trials[0].matchedPassageRequired,false);assert.equal(free.state.trials[0].matchedPassage,seconds>=5);assert.equal(free.state.trials[0].researchRecorded,true);assert.equal(free.state.trials[0].recorded,false);assert.match(free.state.message,mode==="open"?/private owner research/:/counted toward the Free Listening ranking/);}}
console.log("PASS consented free-listening modes collect actual timing and count only eligible Blind choices in Free Listening.");

for(const mode of ["blind","bring","open"]){const h=harness({mode,sharedAdmin:true});h.state.trialId=null;await vm.runInContext("vote(0)",h.context);assert.equal(h.calls.length,0);assert.equal(h.state.trials.length,1);assert.equal(h.state.trials[0].adminTestOnly,true);assert.equal(h.state.trials[0].recorded,false);}
console.log("PASS admin comparisons in every mode remain private even with matched listening and no server trial.");

const feedbackReset=harness();feedbackReset.state.researchComparisonId="old-run";vm.runInContext("resetFeedback()",feedbackReset.context);assert.equal(feedbackReset.state.researchComparisonId,null);assert.notEqual(feedbackReset.state.openFeedbackIdRef.current,"old");console.log("PASS a new comparison clears its prior research ID and feedback key.");

// The shared listening time comes with every report of the player, so no timer has to ask for it while nothing plays.
{const seen=[];let shared=6;const heard=vm.createContext({lastHeardRef:{current:[0,0]},touchBlind(){},setHeard:value=>seen.push([...value]),setCommonHeard:value=>seen.push(value),musicPanelRef:{current:{snapshot:()=>({overlapSeconds:shared})}}});
vm.runInContext(ts.transpile(handlers.get("handleHeard"),{target:ts.ScriptTarget.ES2022}),heard);
vm.runInContext("handleHeard([6,6])",heard);shared=0;vm.runInContext("handleHeard([0,0])",heard);heard.musicPanelRef.current=null;vm.runInContext("handleHeard([0,0])",heard);
assert.deepEqual(seen,[[6,6],6,[0,0],0,[0,0],0],"A reset clears the shared time at once, so an old one cannot unlock a vote");}
console.log("PASS the shared listening time follows every report of the player, also after a reset.");
