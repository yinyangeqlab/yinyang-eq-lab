// Back, Next and Random in the tuning players: what was heard comes back, and the listener's own downvotes are left out.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const root = new URL("../../../site/", import.meta.url);
const songs = ["d", "b", "a", "c"].map(url => ({ url, title: `Song ${url.toUpperCase()}`, artist: "Test", filename: `${url}.mp3` }));
let votes = {};
function load(path, modules) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const loaded = { exports: {} };
  new Function("module", "exports", "require", outputText)(loaded, loaded.exports, name => modules[name] ?? assert.fail(`Unexpected import ${name}`));
  return loaded.exports;
}
const preferences = load("lib/music-preferences.ts", {});
const { hearSong, isDownvoted, NO_TRAIL, randomSong, songList, songsByTitle, stepSong } = load("lib/song-steps.ts", {
  "@/lib/music-catalog": { listeningPool: songs }, "@/lib/music-display": { musicDisplayTitle: title => title },
  "@/lib/music-preferences": { ...preferences, currentMusicChoices: () => votes }, "@/lib/search": load("lib/search.ts", {}),
});
assert.deepEqual(songsByTitle.map(song => song.url), ["a", "b", "c", "d"], "the Jukebox order");
const list = songList("a", []);
const step = (trail, song, direction) => stepSong(trail, song, direction, list, isDownvoted);

let now = step(NO_TRAIL, "a", 1);
assert.equal(now.song, "b", "Next follows the list");
let trail = hearSong(now.trail, "d");
now = step(trail, "d", -1); assert.equal(now.song, "b", "Back returns to the song heard before, not to the one before it in the list");
now = step(now.trail, "b", -1); assert.equal(now.song, "a");
now = step(now.trail, "a", 1); assert.equal(now.song, "b");
now = step(now.trail, "b", 1); assert.equal(now.song, "d", "Next goes forward again through what was heard");
now = step(now.trail, "d", 1); assert.equal(now.song, "a", "the list starts again after its last song");
assert.equal(step(NO_TRAIL, "a", -1).song, "d", "Back at the first song goes round");

votes = { b: "pass", c: "keep" };
assert.equal(step(NO_TRAIL, "a", 1).song, "c", "Next leaves out a downvoted song");
trail = hearSong(hearSong(hearSong(NO_TRAIL, "a"), "b"), "d");
now = step(trail, "d", -1); assert.equal(now.song, "b", "Back still returns to a downvoted song that was heard");
now = step(step(now.trail, "b", -1).trail, "a", 1); assert.equal(now.song, "d", "but Next passes over it");
for (let i = 0; i < 200; i++) assert.ok(["c", "d"].includes(randomSong("a")), "Random leaves out the song on now and the downvotes");
votes = Object.fromEntries(songs.map(song => [song.url, "pass"]));
assert.notEqual(randomSong("a"), "a"); assert.ok(randomSong("a"), "Random still plays when everything is downvoted");
assert.equal(step(NO_TRAIL, "a", 1), null, "Next stays when nothing is left");

votes = {};
const [one, two, other] = ["1.mp3", "2.mp3", "3.mp3"].map(name => new File([name], name));
assert.deepEqual(songList(one, [one, two]), [one, two], "a listener's own songs step through each other");
assert.equal(stepSong(NO_TRAIL, one, 1, songList(one, [one, two])).song, two);
assert.equal(stepSong(NO_TRAIL, other, 1, songList(other, [])).song, "a", "a single file goes on in the library");
assert.equal(stepSong(NO_TRAIL, other, -1, songList(other, [])).song, "d");
let long = NO_TRAIL;
for (let i = 0; i < 500; i++) long = hearSong(long, String(i));
assert.ok(long.heard.length <= 200 && long.heard[long.at] === "499", "a long visit does not grow without end");

// Where they are, and where they must not be: a comparison keeps its song.
const read = path => readFileSync(new URL(path, root), "utf8");
for (const page of ["app/preference-tuning/editor.tsx", "app/preference-tuning/guided/guided-tuning.tsx", "app/ear-tuning/page.tsx"]) assert.match(read(page), /<SongTransport[\s\S]*<SongVote/, page);
const ab = read("app/eq-compare/page.tsx");
assert.match(ab, /votes=\{[^\n]*<SongVote/); assert.doesNotMatch(ab, /SongTransport/, "A/B EQs offer votes only");
const guided = read("app/preference-tuning/guided/guided-tuning.tsx"), blind = guided.slice(guided.indexOf("function Compare("));
assert.doesNotMatch(blind.slice(0, blind.indexOf("\n}\n")), /SongTransport/, "blind rounds keep their song");
console.log("Song steps: history, order, downvotes, own files and placement pass.");
