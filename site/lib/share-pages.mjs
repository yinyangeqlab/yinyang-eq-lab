// One table of link-preview copy for every page. The Next layouts and the edge
// gate both read it, so a shared URL previews the page it points to (Discord,
// Slack, iMessage, social sites) whether or not the visitor can open it.
// Everything here is public marketing copy; private pages get a neutral card.

import { AUDIO_FACTS_DESCRIPTION, AUDIO_FACTS_PATH, AUDIO_FACTS_TITLE, audioFacts, audioFactPath } from "./audio-facts.mjs";
import { companionTrailers } from "./companion-trailer.mjs";

export const SITE_ORIGIN = "https://yinyangeq.com";
export const SITE_NAME = "YinYang EQ";
export const FITTER_GUIDE_PATH = "/glossary/eq-fitting";
export const LISTENING_METHODOLOGY_PATH = "/glossary/methodology";
export const EQ_FITTER_CHART = {
  path: "/share/eq-fitter-benchmark.jpg", width: 2088, height: 1218,
  alt: "Median error and peak boost across 14 cases. YinYang PEQdB has the lowest RMS error through 10 kHz at 0.13 dB. YinYang Movable Bands has the lowest RMS error through 20 kHz at 0.42 dB. Studio Standard has the lowest peak boost at 1.64 dB.",
};
export const SHARE_IMAGE_SIZE = { width: 2400, height: 1260 };
export const SHARE_MOTION_SIZE = { width: 1920, height: 1008 };
export const SHARE_MOTION_FPS = 60;
export const SHARE_MOTION_SECONDS = 3.6;
// Bump when the generated artwork changes so unfurlers fetch the new images.
const SHARE_ART_REVISION = "20261219-smooth-mountains";
// Verified source for the generated stills and motion cards. The preview check
// catches changes to the homepage fallback before stale artwork can ship again.
export const SHARE_SCENE_SHA256 = "f68c51a7d1876ee6a87da7a4f83d4d6ec9a9241c804c9e1964f4100777093265";

const WELCOME_IMAGE = { path: "/share/welcome.jpg", ...SHARE_IMAGE_SIZE, alt: "A red and blue yin-yang over mountains and water beneath a night aurora" };

export const PHONE_EQ_SHARE_PATH = "/android?tour=phone-eq";
const phoneEqPage = {
  path: "/android", canonicalSearch: "?tour=phone-eq", slug: "phone-eq", kind: "phoneEq", stillOnly: true,
  title: "YYEQ PhoneEQ | YinYang EQ", description: "System-wide parametric EQ for Android media and games. Create, import and save presets without a Qudelix. Android 13+; playback requires Shizuku.",
  tagline: "System-wide EQ for Android media and games.", imageAlt: "YYEQ PhoneEQ Home and Create EQ screens on Android.",
};
const qudelixPage = {
  path: "/android", canonicalSearch: "?tour=qudelix", slug: "qudelix-companion", kind: "qudelixApps", stillOnly: true,
  title: "YYEQ 5K | YinYang EQ", description: "Build, import and manage EQ presets for the original Qudelix 5K and 5K Plus on Android.",
  tagline: "EQ for the Qudelix 5K and 5K Plus.", imageAlt: "The Qudelix 5K and 5K Plus.",
};
const musicLibraryPage = { path: "/music-library", slug: "music-library", kind: "library", title: "Music library | YinYang EQ", description: "Explore music used under open licenses or with artist permission, find recordings, or suggest a song.", tagline: "The music behind every comparison." };
const songSuggestions = {
  ...musicLibraryPage,
  slug: "song-suggestions",
  title: "Song Suggestions | YinYang EQ",
  description: "Suggest a song for the Listening Pool and explore tracks other listeners have suggested.",
  tagline: "Suggest the next song to compare.",
  canonicalSearch: "?view=suggestions",
};

/** kind drives the artwork in scripts/generate-share-cards.mjs. */
const factsArtwork = {
  kind: "book", artworkSlug: "glossary-guides",
  image: { path: "/share/glossary-guides.jpg", ...SHARE_IMAGE_SIZE, alt: "Glossary & Guides" },
};

export const sharePages = [
  { path: "/listen", slug: "listen", kind: "modes", title: "Headphone EQ Listening Tests | YinYang EQ", ogTitle: "Listen", description: "Compare headphone EQ by ear. Build a personal ranking, try a blind test, or choose two settings for an open comparison.", tagline: "Three ways to compare headphone targets." },
  { path: "/software-licenses", slug: "software-licenses", kind: "version", title: "Software Licenses | YinYang EQ", description: "Open-source software credits, licenses and corresponding source for YinYang EQ.", tagline: "Licenses, credits and source code." },
  { path: "/eq-compare", noIndex: true, slug: "eq-compare", kind: "blind", title: "Compare EQs | YinYang EQ", description: "Switch between two EQ presets on one song with your headphones. Hide the names to listen blind.", tagline: "Hear two EQ presets on the same song." },
  { path: "/", slug: "welcome", kind: "home", stillOnly: true, title: "Compare and Tune Headphone EQ | YinYang EQ", ogTitle: SITE_NAME, description: "Hear two headphone EQ settings on the same song, compare presets in blind listening tests, and tune bass, mids, and treble to find the sound you prefer.", image: WELCOME_IMAGE },
  { path: "/shootout", slug: "shootout", kind: "blind", title: "Listen & Results | YinYang EQ", ogTitle: "Hear Hidden Targets, Side By Side", description: "Hear two hidden headphone targets on the same music, pick the one you prefer, and see how listeners rank them.", tagline: "Hear two hidden targets on the same music." },
  { path: "/shootout/personal", slug: "personal", kind: "bracket", title: "Personal Tournament | YinYang EQ", description: "Find your favorite headphone target with a blind tournament that adapts to your choices. Choices stay local by default.", tagline: "A blind bracket that adapts to your choices." },
  { path: "/preference-tuning", slug: "preference-tuning", kind: "soundWheel", imageAlt: "A sound wheel next to the starting and adjusted target curves. Moving toward Deep raises the bass.", title: "Advanced tuning | YinYang EQ", ogTitle: "Advanced tuning", description: "Move around the sound wheel to shape your target curve, and hear the changes with your own music.", tagline: "Move the sound wheel. Hear your target change." },
  { path: "/ear-tuning", slug: "ear-tuning", kind: "finder", title: "Peak & dip finder | YinYang EQ", description: "Practice hearing peaks and dips, then use tones, pink noise or music to find and adjust them on your headphones.", tagline: "Hear the difference. Find the frequency." },
  { path: "/community-preferences", slug: "community", kind: "community", title: "Community Preferences | YinYang EQ", description: "Patterns from Personal Tournaments, checked against a separate randomized reference sample.", tagline: "What do listeners prefer? A careful pilot." },
  musicLibraryPage,
  { path: "/curve-credits", slug: "curve-credits", kind: "credits", title: "Targets & Credits | YinYang EQ", ogTitle: "Targets & Credits", description: "Creators, sources and reuse notes for every built-in target curve.", tagline: "Creators, sources and reuse notes." },
  { path: "/privacy", slug: "privacy", kind: "privacy", title: "Privacy notice | YinYang EQ", description: "How YinYang EQ handles comparison data, what you can choose to share, and how to withdraw or delete it.", tagline: "What is kept, what is shared, your choices." },
  { path: "/terms", slug: "terms", title: "Terms of use | YinYang EQ", description: "Your rights in what you share, how research choices and rankings work, and how YinYang EQ updates the site.", image: WELCOME_IMAGE, artworkSlug: "welcome" },
  { path: "/glossary", slug: "glossary-guides", kind: "book", image: factsArtwork.image, title: "Headphone EQ Glossary and Guides | YinYang EQ", ogTitle: "Glossary", description: "Look up headphone EQ and listening terms, then explore guides to measuring IEMs, fitting EQ, and checking common audio claims.", tagline: "Look up listening and EQ terms." },
  {
    path: "/glossary/iem-measurement", slug: "iem-measurement", title: "Your first IEM measurement with a 711 coupler | YinYang EQ",
    description: "Learn to measure in-ear monitors with a 711 coupler and Room EQ Wizard, with annotated screenshots, AKG comparison plots, and a technical handbook.",
    image: {
      path: "/share/iem-measurement-guide.jpg", ...SHARE_IMAGE_SIZE,
      alt: "Capra Audio 711 coupler on the measurement bench above an AKG frequency-response comparison.",
    },
  },
  { ...factsArtwork, path: AUDIO_FACTS_PATH, slug: "audio-facts", title: `${AUDIO_FACTS_TITLE} | YinYang EQ`, description: AUDIO_FACTS_DESCRIPTION },
  { ...factsArtwork, path: LISTENING_METHODOLOGY_PATH, slug: "listening-methodology", title: "Listening and EQ methodology | YinYang EQ", description: "How YinYang EQ runs listening comparisons, builds rankings, fits targets and helps you adjust headphone EQ." },
  ...audioFacts.map(fact => ({
    ...factsArtwork, path: audioFactPath(fact.slug), slug: `audio-fact-${fact.slug}`,
    title: `${fact.title} | YinYang EQ`, description: fact.answer,
  })),
  {
    path: FITTER_GUIDE_PATH, slug: "eq-fitter-benchmark-all-band", kind: "benchmark", stillOnly: true,
    title: "EQ fitter benchmark | YinYang EQ",
    description: "Compare All-Band Fit and other Auto EQ fitters by curve-fit error and peak boost at 10, 15, 20 and 30 bands.",
    tagline: "Featuring All-Band Fit.",
  },
  { path: "/wallpapers", slug: "wallpapers", image: WELCOME_IMAGE, artworkSlug: "welcome", title: "Wallpapers | YinYang EQ", description: "Free YinYang EQ background art for your phone or desktop." },
  { path: "/miscellaneous", slug: "miscellaneous", image: WELCOME_IMAGE, artworkSlug: "welcome", title: "Miscellaneous | YinYang EQ", description: "YinYang EQ apps for Android and free background art wallpapers for your phone or desktop." },
  { path: "/shortcuts", slug: "shortcuts", kind: "keys", title: "Help & hotkeys | YinYang EQ", description: "Playback hotkeys and display preferences for comparisons.", tagline: "Playback hotkeys for every comparison." },
  companionTrailers.landscape,
  companionTrailers.portrait,
  { path: "/android", slug: "android", kind: "androidApps", stillOnly: true, title: "YinYang EQ for Android | Phone EQ and Qudelix 5K Companion", ogTitle: "YinYang EQ for Android", description: "Build presets in the Qudelix 5K Companion and apply system-wide EQ to Android media and games with YinYang Phone EQ and Shizuku.", tagline: "Phone EQ and Qudelix 5K Companion.", imageAlt: "YYEQ PhoneEQ Home and the Qudelix 5K and 5K Plus." },
  { path: "/about", slug: "about", kind: "journal", title: "About us | YinYang EQ", description: "YinYang EQ is a listening lab for anyone curious about how their headphones sound. Compare, tune and find a sound you enjoy.", tagline: "Find what sounds right to you." },
  { path: "/version", slug: "version", kind: "history", title: "About this version | YinYang EQ", description: "Release information, source code and bug reporting for YinYang EQ.", tagline: "Release notes, source and bug reports." },
  { path: "/listeners/yinyangeq", slug: "journal", kind: "journal", title: "YinYangEQ listening journal | YinYang EQ", description: "Tests, listening notes and gear the account owner chose to publish.", tagline: "Tests, notes and gear, published by choice." },
  { path: "/share-shootout", slug: "share-shootout", kind: "embed", title: "Create a shareable shootout | YinYang EQ", ogTitle: "Create a shareable blind shootout", description: "Pick two to four targets, share one link, and collect anonymous blind A/B votes. You decide whether to share the results.", tagline: "One link. Anonymous blind votes. Your data." },
  { path: "/my-data", slug: "private", title: "My data | YinYang EQ", description: "Review, export or delete the data saved for this browser.", private: true },
  { path: "/participation", slug: "private", title: "Participation Choices | YinYang EQ", description: "Review and change how your comparison data is used.", private: true },
  { path: "/companion-link", slug: "private", title: "Companion sync | YinYang EQ", description: "Private account page.", private: true },
  { path: "/account-sync", slug: "private", title: "Sync & devices | YinYang EQ", description: "Private account page.", private: true },
  { path: "/sync-recovery", slug: "private", title: "Sync recovery | YinYang EQ", description: "Private account page.", private: true },
  { path: "/you", slug: "private", title: "You | YinYang EQ", description: "Private account page.", private: true },
  { path: "/my-profile", slug: "private", title: "Profile | YinYang EQ", description: "Private account page.", private: true },
  { path: "/profile-access", slug: "private", title: "Approved Device Access | YinYang EQ", description: "Private account page.", private: true },
  { path: "/sync", slug: "private", title: "Link A Browser | YinYang EQ", description: "Private account page.", private: true },
  { path: "/pair", slug: "private", title: "Link A Browser | YinYang EQ", description: "Private account page.", private: true },
  { path: "/devices", slug: "private", title: "Devices | YinYang EQ", description: "Private account page.", private: true },
  { path: "/access", slug: "private", title: "Sign In | YinYang EQ", description: "Private page.", private: true },
  {
    path: "/preference-tuning/quick", slug: "quick-autoeq", kind: "quickFit", stillOnly: true,
    title: "Quick AutoEQ | YinYang EQ",
    imageAlt: "Moondrop Blessing 2 fitted to Harman in-ear 2019 with 15 bands, at 0.05 dB RMS error from 20 Hz to 10 kHz.",
    description: "Choose your headphones and a target sound. AutoEQ matches them, and you can hear it, save it or adjust it.",
    tagline: "Match your headphones to a target sound.",
  },
  {
    path: "/preference-tuning/guided", slug: "guided-personal-eq", kind: "guided", stillOnly: true, noIndex: true,
    title: "Guided personal EQ | YinYang EQ",
    description: "Move the sound wheel to shape bass, presence and treble together, then compare your EQ with the sound you started from.",
    tagline: "Shape your sound with the guided wheel.",
    imageAlt: "The Guided tuning sound wheel with bass, presence and treble controls.",
  },
  { path: "/test-history", slug: "private", title: "Private Page | YinYang EQ", description: "Private page.", private: true },
  { path: "/owner-research", slug: "private", title: "Private Research Admin | YinYang EQ", ogTitle: "Private Page | YinYang EQ", description: "Private page.", private: true },
  { path: "/admin-login", slug: "private", title: "Private Page | YinYang EQ", description: "Private page.", private: true },
  { path: "/owner-login", slug: "private", title: "Private Page | YinYang EQ", description: "Private page.", private: true },
];

// Paths that only redirect elsewhere share the destination's card.
const aliases = { "/android/download": "/android", "/q5k4android": "/android", "/q5k4android/trailer": "/android/trailer", "/q5k4android/trailer/portrait": "/android/trailer/portrait", "/personal-tuning": "/preference-tuning", "/home": "/" };

// Shootout tabs and modes are query parameters on one route.
const shootoutVariants = [
  { query: ["mode", "blind"], slug: "blind-research", kind: "blind", title: "Blind Research | YinYang EQ", description: "Compare hidden targets across a broad, non-elimination pool. Eligible comparisons contribute to Research Rankings.", tagline: "Hidden targets. A broad, fair pool." },
  { query: ["mode", "open"], slug: "open-comparison", kind: "open", title: "Open Comparison | YinYang EQ", description: "Choose two named targets yourself, revisit a favorite, or explore your own private curves.", tagline: "Pick two named targets and compare." },
  { query: ["tab", "rankings"], slug: "rankings", kind: "ranking", title: "Research Rankings | YinYang EQ", description: "View eligible blind-comparison results and how the scores work. Rankings describe target preferences; no listener skill score is inferred.", tagline: "Preferences for target curves, not listener scores." },
];
const privateShootoutTabs = new Set(["measurements", "profile", "eqs", "upload"]);

export const privateShareCard = { path: "/my-data", slug: "private", kind: "privacy", title: "Private Page | YinYang EQ", description: "Private page.", private: true };
export const sharedShootoutCard = {
  path: "/share-shootout", slug: "shared-shootout", kind: "embed",
  title: "Blind shootout | YinYang EQ", description: "Compare hidden headphone targets and pick the sound you prefer.",
  tagline: "Same song, two sounds, your choice.",
};

function normalize(pathname) {
  let path = String(pathname || "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return aliases[path] ?? path;
}

/** Returns the preview entry for a pathname (+ optional search string), or null when the path has none. */
export function sharePageFor(pathname, search = "") {
  const path = normalize(pathname);
  if (path === "/discover") return sharePageFor("/shootout", "?tab=rankings");
  const base = sharePages.find(page => page.path === path);
  if (!base || !search) return base ?? null;
  const params = new URLSearchParams(search);
  if (path === "/android" && params.get("tour") === "phone-eq") return phoneEqPage;
  if (path === "/android" && params.get("tour") === "qudelix") return qudelixPage;
  if (path === "/listen") {
    const mode = params.get("mode");
    if (mode === "personal") return { ...sharePages.find(page => page.slug === "personal"), path, canonicalSearch: "?mode=personal" };
    if (mode === "blind" || mode === "bring" || mode === "open") {
      const { query, ...card } = shootoutVariants.find(({ query: [key, value] }) => key === "mode" && value === (mode === "bring" ? "blind" : mode));
      return { ...card, path, canonicalSearch: `?mode=${mode}` };
    }
  }
  if (path === "/music-library" && params.get("view") === "suggestions") {
    return songSuggestions;
  }
  if (path === "/shootout") {
    // An explicit listening mode takes precedence over a tab on a fresh visit.
    const variant = shootoutVariants.find(({ query: [key, value] }) => {
      const requested = params.get(key);
      return requested === value || (value === "blind" && requested === "bring");
    });
    if (variant) {
      const { query: [key], ...card } = variant;
      const canonicalSearch = `?${key}=${params.get(key)}`;
      return { ...card, path, canonicalSearch };
    }
    const tab = params.get("tab");
    if (privateShootoutTabs.has(tab)) return { ...privateShareCard, path, canonicalSearch: `?tab=${tab}` };
    if (tab === "music") return { ...songSuggestions, path, canonicalSearch: "?tab=music" };
  }
  return base;
}

/** Exact public editorial routes; unknown slugs stay outside the guest allowlist. */
export function isPublicAudioFactRoute(pathname) {
  return pathname === `${AUDIO_FACTS_PATH}/sitemap.xml`
    || ((pathname === AUDIO_FACTS_PATH || pathname.startsWith(AUDIO_FACTS_PATH + "/")) && sharePageFor(pathname) !== null);
}

/** Unique animated artwork used by the generators and the review gallery. */
export const shareStillCards = [phoneEqPage, qudelixPage];

export const sharePreviewCards = [
  ...sharePages.filter(page => !page.private && !page.artworkSlug && shareAnimationUrl(page)),
  ...shootoutVariants.map(({ query: [key, value] }) => sharePageFor("/shootout", `?${key}=${value}`)),
  songSuggestions,
  sharedShootoutCard,
  privateShareCard,
];

/** Preview title: Discord and others already show the site name above it. */
export function previewTitle(page) {
  return page.ogTitle ?? page.title.replace(/\s*[|·]\s*YinYang EQ$/, "");
}

export function shareImageUrl(page) {
  const image = page.image ?? { path: `/share/${page.slug}.jpg`, ...SHARE_IMAGE_SIZE, alt: page.imageAlt ?? previewTitle(page) };
  return { url: `${SITE_ORIGIN}${image.path}?v=${SHARE_ART_REVISION}`, width: image.width, height: image.height, alt: image.alt };
}

export function shareAnimationUrl(page) {
  const artwork = page.artworkSlug ?? page.slug;
  if (page.stillOnly || (!page.private && !page.kind)) return null;
  return {
    url: `${SITE_ORIGIN}/share/${artwork}-motion.webp?v=${SHARE_ART_REVISION}`,
    ...SHARE_MOTION_SIZE,
    type: "image/webp", alt: shareImageUrl(page).alt,
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

/** Metadata-only page for link-preview crawlers. Contains no app content. */
export function shareHtml(page, { origin = SITE_ORIGIN, pathname = page.path, animated = false } = {}) {
  const motion = animated ? shareAnimationUrl(page) : null;
  const image = motion ?? shareImageUrl(page);
  const sharedUrl = origin + pathname + (page.canonicalSearch ?? "");
  const canonical = page.canonicalPath ? origin + page.canonicalPath : sharedUrl;
  const title = previewTitle(page);
  const description = page.description;
  const meta = [
    ["og:type", page.video ? "video.other" : "website"], ["og:site_name", SITE_NAME], ["og:title", title], ["og:description", description], ["og:url", sharedUrl],
    ["og:image", image.url], ["og:image:type", motion?.type ?? "image/jpeg"],
    ["og:image:width", image.width], ["og:image:height", image.height], ["og:image:alt", image.alt],
    ...(page.video ? [["og:video", origin + page.video.path], ["og:video:secure_url", origin + page.video.path], ["og:video:type", "video/mp4"], ["og:video:width", page.video.width], ["og:video:height", page.video.height]] : []),
    ["twitter:card", "summary_large_image"], ["twitter:title", title], ["twitter:description", description],
    ...(animated ? [] : [["twitter:image", image.url]]),
  ];
  const attr = ([key, value]) => `<meta ${key.startsWith("og:") ? "property" : "name"}="${key}" content="${escapeHtml(value)}">`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>${escapeHtml(page.private ? title : page.title)}</title><meta name="description" content="${escapeHtml(description)}">`
    + (page.private || page.noIndex ? `<meta name="robots" content="noindex,nofollow">` : "")
    + `<link rel="canonical" href="${escapeHtml(canonical)}">${meta.map(attr).join("")}<meta name="theme-color" content="#58d8c9"></head>`
    + `<body style="background:#000;color:#edf3f7;font-family:Arial,sans-serif;padding:24px"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>`
    + `<p><a style="color:#58d8c9" href="${escapeHtml(sharedUrl)}">Open ${SITE_NAME}</a></p></body></html>`;
}

/** Fields for Next's Metadata export; ordinary clients get the still card. */
export function shareMetadataFields(path, search = "") {
  const page = sharePageFor(path, search) ?? { ...privateShareCard, path };
  const destination = page.path + (page.canonicalSearch ?? "");
  const image = shareImageUrl(page);
  const title = previewTitle(page);
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: page.canonicalPath ?? destination },
    ...(page.private || page.noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: { type: page.video ? "video.other" : "website", ...(page.video ? { videos: [{ url: SITE_ORIGIN + page.video.path, secureUrl: SITE_ORIGIN + page.video.path, type: "video/mp4", width: page.video.width, height: page.video.height }] } : {}), siteName: SITE_NAME, title, description: page.description, url: destination, images: [image] },
    twitter: { card: "summary_large_image", title, description: page.description, images: [image.url] },
  };
}

// Crawlers that unfurl links. A spoofed User-Agent only ever receives the
// public copy above, so this is a routing convenience, not an access control.
const unfurlAgents = /(discordbot|twitterbot|slackbot|slack-imgproxy|facebookexternalhit|facebot|linkedinbot|whatsapp|telegrambot|mastodon|skypeuripreview|embedly|redditbot|pinterest|bluesky|cardyb|viber|vkshare|iframely)/i;
export function prefersAnimatedShare(userAgent) {
  return /discordbot/i.test(userAgent ?? "");
}
export function isUnfurlCrawler(userAgent) {
  return typeof userAgent === "string" && userAgent.length < 600 && unfurlAgents.test(userAgent);
}
