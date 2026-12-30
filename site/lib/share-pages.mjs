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
export const SHARE_IMAGE_SIZE = { width: 2400, height: 1260 };
export const SHARE_MOTION_SIZE = { width: 1920, height: 1008 };
export const SHARE_MOTION_FPS = 30;
// Bump when the generated artwork changes so unfurlers fetch the new images.
const SHARE_ART_REVISION = "20261230-upright";
// The homepage print on the cards. The preview check compares it, so a new homepage picture cannot ship with old cards.
export const SHARE_SCENE_SHA256 = "f14d6c75dbe01670e516b5057c1a6d3f54222f33a7390a118976d7038b1472a3";

const WELCOME_IMAGE = { path: "/share/welcome.jpg", ...SHARE_IMAGE_SIZE, alt: "Hear the difference. A red mountain and a blue wave meet under a yin-yang sun, with Sound A, Play and Sound B below." };

export const PHONE_EQ_SHARE_PATH = "/android?tour=phone-eq";
const phoneEqPage = {
  path: "/android", canonicalSearch: "?tour=phone-eq", slug: "phone-eq",
  title: "YYEQ PhoneEQ | YinYang EQ", description: "System-wide parametric EQ for Android media and games. Create, import and save presets without a Qudelix. Android 13+; playback requires Shizuku.", imageAlt: "YYEQ PhoneEQ Home and Create EQ screens on Android.",
};
const qudelixPage = {
  path: "/android", canonicalSearch: "?tour=qudelix", slug: "qudelix-companion",
  title: "YYEQ 5K | YinYang EQ", description: "Build, import and manage EQ presets for the original Qudelix 5K and 5K Plus on Android.", imageAlt: "The Qudelix 5K and 5K Plus.",
};
const musicLibraryPage = { path: "/music-library", slug: "music-library", title: "Music Library | YinYang EQ", description: "Browse recordings by genre, add your own music and use a saved EQ. Zoom into the waveform to loop a passage.", imageAlt: "Album covers above a player with a waveform." };
const songSuggestions = {
  ...musicLibraryPage,
  slug: "song-suggestions", imageAlt: "The red mountain and blue wave print, a waveform and a Suggest a Song button.",
  title: "Song Suggestions | YinYang EQ",
  description: "Suggest a recording for future comparisons or browse other listeners’ picks. Suggestions go to the owner for review.",
  canonicalSearch: "?view=suggestions",
};

/** The pictures are drawn by scripts/share-scenes, one scene for each slug. */
const factsArtwork = {
  artworkSlug: "audio-facts",
  image: { path: "/share/audio-facts.jpg", ...SHARE_IMAGE_SIZE, alt: "Audio Fact Checks" },
};

export const sharePages = [
  { path: "/listen", slug: "listen", motionSeconds: 9.6, title: "Headphone EQ Listening Tests | YinYang EQ", ogTitle: "Compare", description: "Hear headphone targets side by side. Run a personal tournament, vote blind, choose two targets by name or compare two EQ presets." },
  { path: "/software-licenses", slug: "software-licenses", title: "Software Licenses | YinYang EQ", description: "Find the open-source libraries behind YinYang EQ, read their licenses and download the corresponding source." },
  { path: "/eq-compare", noIndex: true, slug: "eq-compare", motionSeconds: 7.5, title: "A/B EQs | YinYang EQ", description: "Load two EQ presets and switch between them without restarting the song. Hide their names for a blind comparison." },
  { path: "/", slug: "welcome", title: "Compare and Tune Headphone EQ | YinYang EQ", ogTitle: SITE_NAME, description: "Hear two headphone EQ settings on the same song, compare presets in blind listening tests, and tune bass, mids, and treble to find the sound you prefer.", image: WELCOME_IMAGE },
  { path: "/shootout", slug: "shootout", motionSeconds: 7.5, title: "Listen & Results | YinYang EQ", ogTitle: "Target Shootout", description: "Compare two headphone targets without seeing their names, then see how your choice compares with other listeners’ votes." },
  { path: "/shootout/personal", slug: "personal", motionSeconds: 7.5, title: "Personal Tournament | YinYang EQ", description: "Choose between anonymous tunings on the same music. Each matchup helps narrow down your favorite headphone targets." },
  { path: "/preference-tuning", slug: "preference-tuning", motionSeconds: 8, imageAlt: "The sound wheel moves and the bass, mids and treble sliders and a measured Moondrop Blessing 2 curve follow.", title: "Advanced Tuning | YinYang EQ", ogTitle: "Advanced Tuning", description: "Move the sound wheel or edit individual filters. Compare your changes with the starting EQ, then save or export your preset." },
  { path: "/graph-viewer", slug: "graph-viewer", imageAlt: "Measured curves of the Sennheiser HD 600, Sennheiser HD 650 and AKG K371 over a dashed Harman over-ear 2018 target.", title: "Graph Viewer | YinYang EQ", description: "Overlay headphone measurements, targets and EQs, align them at any frequency, and keep every curve in view." },
  { path: "/ear-tuning", slug: "ear-tuning", motionSeconds: 8, title: "Peak & Dip Finder | YinYang EQ", description: "Practice hearing peaks and dips, then use music, noise or a test tone to locate a problem and try a correction." },
  { path: "/community-preferences", slug: "community", title: "Community Preferences | YinYang EQ", description: "Learn how the community preference study works. Results stay private until they are validated." },
  musicLibraryPage,
  { path: "/curve-credits", slug: "curve-credits", title: "Credits | YinYang EQ", ogTitle: "Credits", description: "Find the creators, sources and licenses behind the target curves, music and cover images in YinYang EQ." },
  { path: "/privacy", slug: "privacy", title: "Privacy Notice | YinYang EQ", description: "See what the site stores, how comparison data is used and how to change sharing choices or remove your data." },
  { path: "/terms", slug: "terms", title: "Terms of Use | YinYang EQ", description: "Read the rules for sharing music and EQs, participating in comparisons and using community results." },
  { path: "/glossary", slug: "glossary-guides", title: "Headphone EQ Glossary and Guides | YinYang EQ", ogTitle: "Glossary", description: "Look up a listening term or open a practical guide to measuring IEMs, fitting EQ and checking audio claims." },
  {
    path: "/glossary/iem-measurement", slug: "iem-measurement", title: "Your First IEM Measurement with a 711 Coupler | YinYang EQ",
    description: "Learn to measure in-ear monitors with a 711 coupler and Room EQ Wizard, with annotated screenshots, AKG comparison plots, and a technical handbook.",
    image: {
      path: "/share/iem-measurement-guide.jpg", ...SHARE_IMAGE_SIZE,
      alt: "Capra Audio 711 coupler on the measurement bench above an AKG frequency-response comparison.",
    },
  },
  { path: AUDIO_FACTS_PATH, slug: "audio-facts", title: `${AUDIO_FACTS_TITLE} | YinYang EQ`, description: AUDIO_FACTS_DESCRIPTION },
  { path: LISTENING_METHODOLOGY_PATH, slug: "listening-methodology", title: "Listening and EQ Methodology | YinYang EQ", description: "Explore how we match headphone responses to targets, run listening comparisons and turn votes into rankings." },
  ...audioFacts.map(fact => ({
    ...factsArtwork, path: audioFactPath(fact.slug), slug: `audio-fact-${fact.slug}`,
    title: `${fact.title} | YinYang EQ`, description: fact.answer,
  })),
  {
    path: FITTER_GUIDE_PATH, slug: "eq-fitter-benchmark-all-band",
    title: "EQ Fitter Benchmark | YinYang EQ",
    description: "Compare how closely 15 AutoEQ tools match the same seven headphone and target pairs, then look up fit scores for your own headphones.",
    imageAlt: "The five closest of 23 fitter setups at 10 bands, by median RMS to 10 kHz. YinYang All-Band Fit is first at 0.161 dB.",
  },
  { path: "/wallpapers", slug: "wallpapers", title: "Wallpapers | YinYang EQ", description: "Free YinYang EQ background art for your phone or desktop." },
  { path: "/miscellaneous", slug: "miscellaneous", title: "Miscellaneous | YinYang EQ", description: "YinYang EQ apps for Android and free background art wallpapers for your phone or desktop." },
  { path: "/shortcuts", slug: "shortcuts", title: "Help & Hotkeys | YinYang EQ", description: "Find keyboard shortcuts for playback and comparisons, a first listening guide, and ways to report a problem." },
  companionTrailers.landscape,
  companionTrailers.portrait,
  { path: "/android", slug: "android", title: "YinYang EQ for Android | YYEQ 5K and YYEQ PhoneEQ", ogTitle: "YinYang EQ for Android", description: "Build and save presets for the Qudelix 5K and 5K Plus in YYEQ 5K, or apply system-wide EQ to Android media and games with YYEQ PhoneEQ and Shizuku.", imageAlt: "YYEQ PhoneEQ Home and the Qudelix 5K and 5K Plus." },
  { path: "/about", slug: "about", title: "About Us | YinYang EQ", description: "Learn why we built YinYang EQ and how listening tests, measurements and personal tuning work together." },
  { path: "/version", slug: "version", title: "About This Version | YinYang EQ", description: "Read the latest changes, browse the source code and find where to report a bug." },
  { path: "/listeners/yinyangeq", slug: "journal", title: "YinYangEQ Listening Journal | YinYang EQ", description: "Browse the comparisons, listening notes and equipment this listener has chosen to share." },
  { path: "/share-shootout", slug: "share-shootout", title: "Create a Shareable Shootout | YinYang EQ", ogTitle: "Create a Shareable Blind Shootout", description: "Choose the targets, send one link and collect anonymous votes. Review the results before deciding whether to share them." },
  { path: "/my-data", slug: "private", title: "My Data | YinYang EQ", description: "Review, export or delete the data saved for this browser.", private: true },
  { path: "/participation", slug: "private", title: "Participation Choices | YinYang EQ", description: "Review and change how your comparison data is used.", private: true },
  { path: "/companion-link", slug: "private", title: "Companion Sync | YinYang EQ", description: "Private account page.", private: true },
  { path: "/account-sync", slug: "private", title: "Sync & Devices | YinYang EQ", description: "Private account page.", private: true },
  { path: "/sync-recovery", slug: "private", title: "Sync Recovery | YinYang EQ", description: "Private account page.", private: true },
  { path: "/you", slug: "private", title: "You | YinYang EQ", description: "Private account page.", private: true },
  { path: "/my-profile", slug: "private", title: "Profile | YinYang EQ", description: "Private account page.", private: true },
  { path: "/profile-access", slug: "private", title: "Approved Device Access | YinYang EQ", description: "Private account page.", private: true },
  { path: "/sync", slug: "private", title: "Link A Browser | YinYang EQ", description: "Private account page.", private: true },
  { path: "/pair", slug: "private", title: "Link A Browser | YinYang EQ", description: "Private account page.", private: true },
  { path: "/devices", slug: "private", title: "Devices | YinYang EQ", description: "Private account page.", private: true },
  { path: "/access", slug: "private", title: "Sign In | YinYang EQ", description: "Private page.", private: true },
  {
    path: "/preference-tuning/quick", slug: "quick-autoeq", motionSeconds: 5,
    title: "Quick AutoEQ | YinYang EQ",
    imageAlt: "A measured Moondrop Blessing 2 before and after AutoEQ. The error from Harman in-ear 2019 falls from 2.01 to 0.05 dB RMS, 20 Hz to 10 kHz.",
    description: "Choose a measurement and a target, compare the fit and export a preset for your EQ app or device.",
  },
  {
    path: "/preference-tuning/guided", slug: "guided-personal-eq", noIndex: true,
    title: "Guided Personal EQ | YinYang EQ",
    description: "Set bass, treble, ear gain and mids by ear, then compare your result with the starting sound in a blind test.",
    imageAlt: "A gold ball trailing sparks through a blue tiled well ringed with white roses, moving toward Crisp. Around it are Vocal, Airy, Fun, Deep and Warm.",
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
  { query: ["mode", "blind"], slug: "blind-research", motionSeconds: 7.5, title: "Blind Comparison | YinYang EQ", ogTitle: "Blind Research", description: "Listen to a randomized pair of hidden targets on the same passage. Eligible comparisons contribute to the research rankings." },
  { query: ["mode", "open"], slug: "open-comparison", motionSeconds: 7.5, title: "Open Comparison | YinYang EQ", description: "Switch between two named targets, revisit a favorite or try a private curve with your headphones." },
  { query: ["tab", "rankings"], slug: "rankings", title: "Research Rankings | YinYang EQ", description: "Explore which targets listeners preferred and how eligible votes are scored. Rankings describe targets, never listener skill." },
];
const privateShootoutTabs = new Set(["measurements", "profile", "eqs", "upload"]);

export const privateShareCard = { path: "/my-data", slug: "private", title: "Private Page | YinYang EQ", description: "Private page.", private: true };
export const sharedShootoutCard = {
  path: "/share-shootout", slug: "shared-shootout", motionSeconds: 7.5,
  title: "Blind Shootout | YinYang EQ", description: "Switch between hidden headphone targets on the same music. Pick the sound you prefer before seeing the names.",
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

/** Every card with a scene of its own. The first list has a still picture only; the second also moves. */
const cards = [
  ...sharePages.filter(page => !page.private && !page.artworkSlug && (page.path === "/" || !page.image)),
  ...shootoutVariants.map(({ query: [key, value] }) => sharePageFor("/shootout", `?${key}=${value}`)),
  songSuggestions, sharedShootoutCard, privateShareCard, phoneEqPage, qudelixPage,
];
export const shareStillCards = cards.filter(page => !shareAnimationUrl(page));
export const sharePreviewCards = cards.filter(shareAnimationUrl);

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
  if (!page.motionSeconds) return null;
  return {
    url: `${SITE_ORIGIN}/share/${artwork}-motion.webp?v=${SHARE_ART_REVISION}`,
    ...SHARE_MOTION_SIZE,
    seconds: page.motionSeconds, type: "image/webp", alt: shareImageUrl(page).alt,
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
    + `<link rel="canonical" href="${escapeHtml(canonical)}">${meta.map(attr).join("")}<meta name="theme-color" content="#bac0cb"></head>`
    + `<body style="background:#000;color:#edf3f7;font-family:Arial,sans-serif;padding:24px"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>`
    + `<p><a style="color:#bac0cb" href="${escapeHtml(sharedUrl)}">Open ${SITE_NAME}</a></p></body></html>`;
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
