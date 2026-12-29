const companionThemes = ["blue", "amoled", "light", "green"];
const previousCompanionScreens = companionThemes.flatMap(theme =>
  ["presets", "eq", "match", "compare", "audio", "usb", "mixer", "collection", "tuning", "debug"]
    .map(screen => `/android/screens/${theme}/${screen}.webp`));

// Shared by the access gate and infrastructure so the bypass cannot drift.
// Private audio, worklets, API responses and HTML must always run the Worker.
export const publicAssetPaths = [
  "/brand-landscape.webp", "/brand-landscape-crimson.webp", "/brand-amoled-crimson.webp", "/brand-avatar.webp", "/brand-avatar.png", "/brand-favicon.png",
  "/brand-amoled.webp", "/brand-avatar-aligned.webp", "/brand-avatar-aligned.png",
  "/brand-amoled-aligned.webp", "/social-preview-aligned-v2.png",
  "/brand-yin-yang.png", "/brand-mark.svg", "/brand-header.svg", "/favicon.svg", "/favicon.ico",
  "/android/qudelix-5k.png", "/android/companion-tour.mp4", "/android/companion-tour-portrait.mp4", "/android/companion-tour.webp", "/android/companion-tour.vtt",
  "/android/companion-btfo.mp4", "/android/companion-btfo-hd.mp4", "/android/companion-btfo.webp", "/android/companion-btfo.vtt",
  "/android/companion-btfo-portrait.webp", "/android/companion-btfo-landscape.mp4", "/android/companion-btfo-landscape.webp",
  ...companionThemes.flatMap(theme =>
    ["eq", "presets", "match", "compare", "output", "audio", "device", "usb", "mixer", "debug"]
      .map(screen => `/android/screens/ui-preview-v4/${theme}/${screen}.webp`)),
  "/android/companion.svg", "/android/manager.svg", "/android/phone-eq.png", "/android/compare.webp",
  // Only the fixed, original instrumental preview is public.
  "/sample-assets/a.flac", "/sample-assets/b.flac",
  "/sample-assets/Barlow-Regular.ttf", "/sample-assets/Barlow-SemiBold.ttf", "/sample-assets/OFL.txt",
  "/sample-assets/destinations/ranking-print.webp", "/sample-assets/destinations/tuning-print.webp",
  "/sample-assets/destinations/comparison-print.webp", "/sample-assets/destinations/contribute-print.webp",
  "/welcome-headphone-carpet.webp", "/welcome-iem-carpet.webp",
  "/vendor/site-help/potion-2m-int4-v1.bin", "/vendor/site-help/LICENSE.txt",
];
// Files that public pages load themselves: the theme script that runs before
// first paint, and the Android page's heading font and product photos. The
// Worker serves them without a visitor identity. They stay out of the static
// bypass list, so the Worker's asset routing configuration does not change.
const publicPageFiles = [
  "/sample-assets/guide-figure-02.webp", "/sample-assets/guide-figure-04.webp",
  "/sample-assets/guide-figure-16.webp", "/sample-assets/wallpaper-swatch.webp",
  "/theme-init.js", "/fonts/public-sans/bold-latin-dace7416.woff2", "/fonts/public-sans/OFL.txt",
  "/android/qudelix-5k-cutout.webp", "/android/qudelix-5k-plus-cutout.webp",
  "/android/screens/manager.webp", "/android/screens/phone-eq/home.webp", "/android/screens/phone-eq/create-eq.webp",
];
// The Android page's theme gallery (site/app/android/gallery.tsx).
const themeTourPattern = /^\/android\/screens\/theme-tour\/(?:yinyangeq|blue|amoled|light|green)\/[a-z0-9-]+\.png$/;
const companionTourScreenIds = [
  "main-eq", "main-grid", "channel-match", "channel-50", "main-30", "presets", "blind-compare",
  "auto-eq", "fit-input", "fit-results", "fit-rankings", "fit-detail", "audio", "audio-output",
  "audio-meters", "original-usb", "original-mic", "channel-swap", "device", "sync", "sync-library",
  "sync-backup", "sync-history", "debug", "themes",
];
const companionTourWebpPaths = new Set(["dark", "mono", "mono-white", "soft-light", "yinyangeq", ...companionThemes].flatMap(theme =>
  companionTourScreenIds.map(screen => `/android/screens/theme-tour/${theme}/${screen}.webp`)));
// Wallpaper downloads follow normal site access: they are not public assets,
// but while the site is open to everyone they need no visitor identity.
const wallpaperPattern = /^\/wallpapers\/(?:files\.json|usage\.txt|[a-z0-9-]+\.(?:jpg|png|mp4|webm|zip))$/;
// The PEQdB engine, its licences and its corresponding source archive (linked
// from /software-licenses) follow the same rule, so anyone who can run the
// engine can also fetch its source without starting a visitor identity. These
// are exactly the files the gate routes as static (peqdbAssetPaths).
const engineDownloadPaths = new Set(["autoeq-wasm.mjs", "autoeq-wasm.wasm", "LICENSE", "COPYING", "RUNTIME-NOTICES.txt", "source.tar.gz"]
  .map(name => "/vendor/peqdb-autoeq/" + name));
export function isOpenSiteDownload(path) { return wallpaperPattern.test(path) || engineDownloadPaths.has(path); }
// Link-preview cards (scripts/generate-share-cards.mjs): static JPEGs and their animated companions.
const shareCardPattern = /^\/share\/[a-z0-9-]+(?:\.jpg|-motion\.(?:webp|avif|gif))$/;
export const publicAssetBypassPatterns = ["!/_next/static/*", "!/share/*",...publicAssetPaths.filter(path => !isCompanionTrailer(path)).map(path => `!${path}`)];
export function isPublicAsset(path) {
  // Cached gallery pages can still request the previous screens through the Worker.
  return path.startsWith("/_next/static/") || shareCardPattern.test(path)
    || publicAssetPaths.includes(path) || publicPageFiles.includes(path) || themeTourPattern.test(path)
    || companionTourWebpPaths.has(path) || previousCompanionScreens.includes(path);
}

export function isCompanionTrailer(path) {
  return path === "/android/companion-tour.mp4" || path === "/android/companion-tour-portrait.mp4"
    || path === "/android/companion-btfo.mp4" || path === "/android/companion-btfo-hd.mp4"
    || path === "/android/companion-btfo-landscape.mp4";
}

// The static binding returns the whole public movie even when a client requests a byte range.
export async function serveCompanionTrailer(request, assets) {
  const upstreamHeaders = new Headers(request.headers);
  upstreamHeaders.delete("Range");
  upstreamHeaders.delete("If-Range");
  const response = await assets.fetch(new Request(request, { headers: upstreamHeaders }));
  if (response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("Range") || "");
  const validator = request.headers.get("If-Range");
  if (request.method !== "GET" || !range || (!range[1] && !range[2])
      || (validator && validator !== headers.get("ETag") && validator !== headers.get("Last-Modified"))) {
    return new Response(response.body, { headers });
  }
  const content = await response.arrayBuffer();
  const length = content.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), length - 1) : length - 1;
  if (start > end || start >= length) {
    headers.set("Content-Range", `bytes */${length}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${length}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(new Uint8Array(content, start, end - start + 1), { status: 206, headers });
}
