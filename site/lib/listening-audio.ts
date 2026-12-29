export type AudioAsset = { bytes: number; sha256: string; mime: string; parts: { path: string; bytes: number }[] };
type AssetFetcher = { fetch(request: Request): Promise<Response> };

// Only these exact packaged MP3s have a verified audio-only representation.
// Offsets stop *before* the Xing/Info frame. prepare-listen-packets verifies
// the original, ID3 boundary, retained timing header and payload digest.
const mp3Payloads: Record<string, { offset: number; sha256: string }> = {
  // library-025
  "f57e655fb82b1152d563da97634490ca645a1f0f7924bbe45d27e476c84fda9c": { offset: 4169728, sha256: "74b50ed14f8f27b6490acf59c0df8403ba51cfd4f652351172716ff128c38a9a" },
  // fma-c91938c3fa07
  "e2697860573f2afe6744e8a6470f5a78cf6535f5b02f28996b0c3cdc806471fa": { offset: 7096108, sha256: "27666e1c00cff449493b474ae608bda9c96b82408858ea62be9bdfa60220bcf4" },
  // fma-c0b58a587e0d
  "6fd3db6ff069b60a4b174540abd654aa59590655f720051e3b5fbbaee97de77b": { offset: 7096253, sha256: "cd6d474022fad7a8f2974018272bb655bc8d4fa06654f969708f62551619484d" },
  // fma-e832d716949f
  "b16a74046e602d474b9f09fb520a63141f3dd624c5e3ec6e493df880509466f9": { offset: 7095773, sha256: "e93d734566c1e1f7162be1a91000334e5a86567fe066f2e027c5921be006ebad" },
  // fma-a1347dc8f276
  "6d729cc0e31ba1fedb77a144f3245ed4bfc7fd8baccfed633d38d4104e894566": { offset: 4013610, sha256: "9ba8acdc010dca2bdcb87a6c15fa25066adf36144f00aaf420ab5b7451cce002" },
  // fma-ec5466cd51eb
  "4e96ec9c215ea0981791848a1bf84494871978d2f68af5e594fb0eef43a17dd7": { offset: 4013622, sha256: "6251329560345d44734c41449478dab2912d87d3faaf159a66c9529920b5780f" },
  // fma-881997570f9f
  "09bb74fb430675a2aa6c3c1894eeb91fa0cb62c8b008fdc444de96580641cd80": { offset: 4013640, sha256: "b5e5954b75429c3f2fba324fc46fb8f1c5471828abc7280c2afeccd5404fb75d" },
};
export function listenMp3(hash: string) {
  return Object.hasOwn(mp3Payloads, hash) ? mp3Payloads[hash] : undefined;
}

export function listenStreamUrl(url: string, hash?: string) {
  return hash && listenMp3(hash) ? url + "?listen=mp3" : url;
}

// The site's private gate checks identity and participation before this route.
// Source bytes are streamed, never decoded, normalized or joined in memory.
export async function serveListeningAudio(request: Request, asset: AudioAsset, assets: AssetFetcher, authorizeBytes?: (bytes:number)=>Promise<Response|null>) {
  // Virtually trim only the selected representation. Native ranges, billing,
  // If-Range and HEAD all use its length and its own strong validator.
  const payload = asset.mime === "audio/mpeg" && new URL(request.url).search === "?listen=mp3"
    ? listenMp3(asset.sha256) : undefined;
  if (payload) asset = { ...asset, bytes: asset.bytes - payload.offset, sha256: payload.sha256 };
  const headers = new Headers({ "Content-Type": asset.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", ETag: `"${asset.sha256}"`, "X-Content-Type-Options": "nosniff" });
  let start = 0, end = asset.bytes - 1;
  const range = request.headers.get("Range");
  let partial = false;
  if (range && (!request.headers.has("If-Range") || request.headers.get("If-Range") === headers.get("ETag"))) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return invalidRange();
    start = match[1] ? Number(match[1]) : Math.max(0, asset.bytes - Number(match[2]));
    end = match[1] && match[2] ? Math.min(asset.bytes - 1, Number(match[2])) : asset.bytes - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= asset.bytes) return invalidRange();
    // A media element may abandon a seek after a few packets. Keep each
    // open-ended 206 bounded. Explicit ranges and full-file fetches stay exact.
    if (match[1] && !match[2] && request.headers.get("Sec-Fetch-Dest")==="audio") {
      end=Math.min(end,start+4*1024*1024-1);
    }
    partial = true; headers.set("Content-Range", `bytes ${start}-${end}/${asset.bytes}`);
  }
  headers.set("Content-Length", String(end-start+1));
  headers.set("X-Listening-Content-Length", String(end-start+1));
  if (request.method === "HEAD") return new Response(null, { status: partial ? 206 : 200, headers });
  const limited = await authorizeBytes?.(end-start+1);
  if (limited) return limited;
  // Pipe range-capable asset bodies natively. Reading every network chunk in
  // JavaScript can exhaust the Free Worker's CPU budget on a large FLAC seek.
  const output = new TransformStream<Uint8Array, Uint8Array>();
  async function pipeParts() {
    let offset = -(payload?.offset ?? 0);
    try {
      for (const part of asset.parts) {
        const first = offset, last = offset + part.bytes - 1; offset += part.bytes;
        if (last < start || first > end) continue;
        const localStart = Math.max(0, start-first), localEnd = Math.min(part.bytes-1, end-first);
        const response = await assets.fetch(new Request(new URL(part.path, request.url), { headers: { Range: `bytes=${localStart}-${localEnd}` } }));
        if (!response.ok || !response.body) throw new Error("Audio asset unavailable");
        if (response.status === 206) {
          if (response.headers.get("Content-Range") !== `bytes ${localStart}-${localEnd}/${part.bytes}`) {
            await response.body.cancel(); throw new Error("Audio asset range mismatch");
          }
          await response.body.pipeTo(output.writable, { preventClose: true });
        } else {
          // Compatibility fallback for asset stores that ignore Range. The live
          // Cloudflare binding honors it and uses the native path above.
          const reader = response.body.getReader(), writer = output.writable.getWriter();
          let position = first;
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              const low = Math.max(0, start-position), high = Math.min(value.length, end-position+1);
              position += value.length;
              if (high > low) await writer.write(value.subarray(low, high));
              if (position > end) break;
            }
          } finally { await reader.cancel(); writer.releaseLock(); }
        }
      }
      const writer = output.writable.getWriter();
      try { await writer.close(); } finally { writer.releaseLock(); }
    } catch (error) {
      console.warn("listening_audio_stream_failed", error instanceof Error ? error.message : "stream failure");
      const writer = output.writable.getWriter();
      try { await writer.abort(error); } finally { writer.releaseLock(); }
    }
  }
  void pipeParts().catch(() => {});
  return new Response(output.readable, { status: partial ? 206 : 200, headers });
  function invalidRange() { headers.set("Content-Range", `bytes */${asset.bytes}`); return new Response(null,{status:416,headers}); }
}
