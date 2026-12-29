// Listen only. Observe native ranges without extra requests or storage.
const watches = new Map();
const rangeSize = 4 * 1024 * 1024;
const maximum = 24 * 1024 * 1024;
self.addEventListener("activate", event => { event.waitUntil(self.clients.claim()); });
self.addEventListener("message", event => {
  const client = event.source, port = event.ports[0];
  if (!port || !client?.id || new URL(client.url).pathname !== "/listen") return;
  const url = new URL(event.data?.url, self.location.origin);
  if (url.origin !== self.location.origin || (url.search && url.search !== "?listen=mp3") || url.hash ||
      !/^\/(?:api\/listening-audio|__local-listening-pool|music\/shantae)\/[\w.-]+$/.test(url.pathname)) return;
  const id = client.id;
  watches.get(id)?.port.close();
  const watch = { url: url.href, port, packets: event.data.packets === true };
  watches.set(id, watch);
  port.onmessage = () => {
    if (watches.get(id) === watch) watches.delete(id);
    port.close();
  };
  // Bound abandoned ports.
  if (watches.size > 16) {
    const first = watches.keys().next().value;
    watches.get(first).port.close();
    watches.delete(first);
  }
});

// Local slice sizes match prepare-listen-packets.mjs.
async function opening(body, watch, clientId, offset, size, total) {
  const reader = body.getReader(), end = offset + size;
  const parts = [];
  let at = offset;
  try {
    while (watches.get(clientId) === watch) {
      const { value, done } = await reader.read();
      if (done) return;
      if (watches.get(clientId) !== watch || value.length > end - at) break;
      for (let i = 0; i < value.length;) {
        const slice = at < 1024 * 1024 ? 65536 : at < rangeSize ? 131072 : 524288;
        const count = Math.min(value.length - i, slice - at % slice);
        parts.push(value.subarray(i, i + count));
        i += count;
        at += count;
        if (at === end || at % slice === 0) {
          watch.port.postMessage({ offset, total, bytes: new Blob(parts) });
          parts.length = 0;
          offset = at;
        }
      }
    }
  } finally {
    // Never wait for the native branch.
    void reader.cancel().catch(() => {});
  }
}

async function observe(response, watch, clientId) {
  if (watches.get(clientId) !== watch || response.redirected || !response.body ||
      !response.headers.get("Content-Type")?.startsWith("audio/")) return;
  const size = Number(response.headers.get("Content-Length") || response.headers.get("X-Listening-Content-Length"));
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("Content-Range") || "");
  if (response.status !== 200 && !(response.status === 206 && range)) return;
  const total = range ? Number(range[3]) : size, offset = range ? Number(range[1]) : 0;
  const bounded = watch.packets ? size <= rangeSize && total <= 100 * 1024 * 1024 : total <= maximum;
  if (!(size > 0 && size <= total && bounded && offset + size <= total) ||
      range && Number(range[2]) + 1 !== offset + size) return;
  const copy = response.clone();
  if (watch.packets && (offset < rangeSize || total > maximum && offset < 3 * rangeSize))
    return opening(copy.body, watch, clientId, offset, size, total);
  const bytes = await (watch.packets ? copy.blob() : copy.arrayBuffer());
  if ((bytes.size ?? bytes.byteLength) === size && watches.get(clientId) === watch)
    watch.port.postMessage({ offset, total, bytes }, watch.packets ? [] : [bytes]);
}

self.addEventListener("fetch", event => {
  const request = event.request, watch = watches.get(event.clientId);
  if (!watch || request.method !== "GET" || request.destination !== "audio" || request.url !== watch.url) return;
  // Forwarded audio can lose Sec-Fetch-Dest. Keep the server's 4 MiB cap.
  const range = /^bytes=(\d+)-$/.exec(request.headers.get("Range") || "");
  let options;
  if (range) {
    const end = Number(range[1]) + rangeSize - 1;
    if (!Number.isSafeInteger(end) || request.mode === "no-cors") return;
    const headers = new Headers(request.headers);
    headers.set("Range", "bytes=" + range[1] + "-" + end);
    options = { headers };
  }
  const network = fetch(request, options);
  event.waitUntil(network.then(response => observe(response, watch, event.clientId)).catch(() => {}));
  event.respondWith(network);
});
