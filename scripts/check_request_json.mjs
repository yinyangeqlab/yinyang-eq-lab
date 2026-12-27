import assert from "node:assert/strict";
import { readJsonObject, RequestInputError } from "../site/lib/request-json.ts";

const json = (body, headers = {}) => new Request("https://example.test/api/targets", {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body,
});

assert.deepEqual(await readJsonObject(json('{"name":"valid"}'), 64), { name: "valid" });
await assert.rejects(readJsonObject(json(`{"name":"${"x".repeat(100)}"}`), 64), error => error instanceof RequestInputError && error.status === 413);
await assert.rejects(readJsonObject(json("[]"), 64), error => error instanceof RequestInputError && error.status === 400);
await assert.rejects(readJsonObject(json("{}", { "Content-Type": "text/plain" }), 64), error => error instanceof RequestInputError && error.status === 415);
for (const body of ["", "{", '{"name":}', "not JSON", new Uint8Array([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d])]) {
  await assert.rejects(readJsonObject(json(body), 64), error => error instanceof RequestInputError && error.status === 400);
}
console.log("Bounded JSON reader rejects oversized and malformed submissions.");
