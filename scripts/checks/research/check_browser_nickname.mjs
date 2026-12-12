// The owner research page names a browser's older, unlinked submissions with the nickname of the one
// account that browser's linked submissions belong to (owner, 2026-12-10). Display only. Synthetic IDs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { singleAccountBrowsers } from "../../../site/lib/browser-nickname.ts";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = file => readFileSync(path.join(root, file), "utf8");

const map = singleAccountBrowsers([
  { browserId: "browser-one", accountId: "account-a" },
  { browserId: "browser-one", accountId: null },
  { browserId: "browser-one", accountId: "account-a" },
  { browserId: "browser-shared", accountId: "account-a" },
  { browserId: "browser-shared", accountId: "account-b" },
  { browserId: "browser-shared", accountId: "account-a" },
  { browserId: "browser-unlinked", accountId: undefined },
  { browserId: null, accountId: "account-c" },
  { browserId: "", accountId: "account-c" },
]);
assert.deepEqual([...map], [["browser-one", "account-a"]], "only a browser with exactly one linked account is matched; a shared browser never is");
assert.equal(singleAccountBrowsers([]).size, 0);

const route = read("site/app/api/owner-research/route.ts");
assert.match(route, /const matchedAccountId = !accountId && browserId \? browserAccounts\.get\(browserId\) \?\? null : null;/, "a submission's own account link always wins");
assert.match(route, /matchedNickname: matchedAccountId \? nicknames\.get\(matchedAccountId\) \?\? null : null,/, "the nickname is read when the page loads, so a later nickname shows on older rows");
assert.match(route, /return \{ accountId, listenerNickname: accountId \? nicknames\.get\(accountId\) \?\? null : null, browserId,/, "the stored account link is reported unchanged");
for (const kind of ["vote", "feedback", "open", "run", "measurement"]) assert.ok(route.includes(`linksFor("${kind}",`), `${kind} submissions contribute browser links`);
assert.doesNotMatch(route, /\.(insert|update|delete)\(/, "the research data route writes nothing");

const table = read("site/components/admin-table.tsx");
assert.match(table, /row\.listenerNickname \|\| displayName\?\.\(row\) \|\| row\.matchedNickname \|\|/);
assert.match(table, /Matched by browser ID · <code>\{matched\(row\)\}<\/code>/, "a matched name is labelled as matched");
console.log("browser nickname: ok");
