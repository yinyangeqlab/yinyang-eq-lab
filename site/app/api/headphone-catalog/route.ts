import { env } from "cloudflare:workers";
import { maintenanceResponse } from "@/lib/maintenance";
import { buildLabel } from "@/lib/release-info";
import autoEq from "@/data/autoeq-catalog.json";
import jaysAudio from "@/data/jaysaudio-catalog.json";
import studio from "@/data/peqdb-studio-catalog.json";
import jaysDownloads from "@/data/peqdb-studio-jays-downloads.json";

const cache = { headers: { "Cache-Control": "public, max-age=3600" } };

const samples = 384;
const recordBytes = 32 + samples * 4;
const packKey = `studio-v1-${studio.graphVersion}.bin`;
type GraphStorage = {
  head(key: string): Promise<{ size: number } | null>;
  get(key: string, options: {range: {offset: number; length: number}}): Promise<{
    size: number; arrayBuffer(): Promise<ArrayBuffer>;
  } | null>;
};

// Per-location budget across all subjects. Count one operation before each
// storage call, including availability probes. The catalog still works offline.
let nextStorageWarning = 0;
async function studioReadAllowed() {
  const limiter = (env as unknown as { MEDIA_LISTENER_LIMIT?: {
    limit(input:{key:string}):Promise<{success:boolean}>
  } }).MEDIA_LISTENER_LIMIT;
  try {
    if ((await limiter?.limit({key:"studio-reads:location"}))?.success === true) return true;
  } catch { /* Fail closed for storage without disabling local search. */ }
  if (Date.now() >= nextStorageWarning) {
    console.warn("studio_storage_limited");
    nextStorageWarning = Date.now() + 60000;
  }
  return false;
}

async function studioCurve(bucket: GraphStorage | undefined, query: URLSearchParams) {
  const unavailable = () => new Response("Measurement unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  const index = query.get("row") ?? "";
  if (!/^\d{1,7}$/.test(index) || Number(index) >= studio.entries.length) return new Response(null, { status: 404 });
  if (query.get("version") !== studio.graphVersion) return new Response(null, { status: 409 });
  if (!bucket) return unavailable();
  if (!await studioReadAllowed()) return new Response("Please retry in a minute", {
    status: 429, headers: { "Cache-Control": "private, no-store", "Retry-After": "60" },
  });
  try {
    const [kind, source, model, variant] = studio.entries[Number(index)];
    const object = await bucket.get(packKey, { range: { offset: Number(index) * recordBytes, length: recordBytes } });
    if (object?.size !== studio.entries.length * recordBytes) return unavailable();
    const bytes = new Uint8Array(await object.arrayBuffer());
    if (bytes.length !== recordBytes) return unavailable();
    // Each fixed-size record is bound to this exact catalog row and payload.
    const key = new TextEncoder().encode(JSON.stringify([kind.toUpperCase(), source, model, variant]));
    const expected = bytes.slice(0, 32);
    bytes.set(new Uint8Array(await crypto.subtle.digest("SHA-256", key)));
    const actual = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (!actual.every((value, i) => value === expected[i])) return unavailable();
    const view = new DataView(bytes.buffer, 32);
    const lines: string[] = [];
    for (let i = 0; i < samples; i++) {
      const db = view.getFloat32(i * 4, true);
      if (!Number.isFinite(db) || Math.abs(db) > 300) return unavailable();
      lines.push(`${20 * 1000 ** (i / (samples - 1))} ${db}`);
    }
    return new Response(lines.join("\n"), { headers: {
      "Cache-Control": "private, no-store", "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return unavailable(); }
}

export async function GET(request: Request) {
  const maintenance = maintenanceResponse();
  if (maintenance) return maintenance;
  const query = new URL(request.url).searchParams;
  if (query.get("catalog") === "peqdb-studio") {
    const storage = (env as unknown as { STUDIO_GRAPHS?: GraphStorage }).STUDIO_GRAPHS;
    if (query.has("row")) return studioCurve(storage, query);
    const pack = storage && await studioReadAllowed() ? await storage.head(packKey).catch(() => null) : null;
    const direct = pack?.size === studio.entries.length * recordBytes ? true : undefined;
    const jaysSourceFiles = jaysDownloads.graphVersion === studio.graphVersion ? jaysDownloads : undefined;
    // Recheck availability after an object upload, outage or binding rollback. The list itself changes only with a release.
    const version = `"studio-${studio.graphVersion}-${buildLabel}-${direct ? "direct" : "search"}"`;
    // A weak tag also survives compression at the edge.
    const headers = { "Cache-Control": "private, no-cache", ETag: `W/${version}` };
    if (request.headers.get("If-None-Match")?.includes(version)) return new Response(null, { status: 304, headers });
    return Response.json({ ...studio, direct, jaysSourceFiles }, { headers });
  }
  return Response.json({ source: "AutoEq + Jay's Audio", checkedAt: autoEq.checkedAt,
    entries: [
      ...autoEq.entries.map(entry => ({ ...entry, catalogProvider: "AutoEq" })),
      ...jaysAudio.entries.map(entry => ({ ...entry, catalogProvider: "Jay's Audio" })),
    ] }, cache);
}
