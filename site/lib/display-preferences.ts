/** Per-browser display preferences. Not in the Sync allowlist; cleared with other yinyang-* site data. */
export type DisplayPreferences = { motion: "auto" | "reduced"; welcomeFlights: boolean; singleKeyShortcuts: boolean; shortcutScope: "everywhere" | "player" | "off"; siteTheme: "system" | "dark" | "light" | "mono"; /** Mono only: white on black, or black on white. */ monoGround: "black" | "white" };

const KEY = "yinyang-display-preferences";
export const DISPLAY_PREFERENCES_EVENT = "yinyang-display-preferences";
let volatileSnapshot: string | null = null;
const defaults: DisplayPreferences = { motion: "auto", welcomeFlights: false, singleKeyShortcuts: true, shortcutScope: "everywhere", siteTheme: "system", monoGround: "black" };

/** Raw stored string; a stable primitive snapshot for useSyncExternalStore. */
export function displayPreferencesSnapshot() {
  try { return volatileSnapshot ?? localStorage.getItem(KEY) ?? "{}"; } catch { return volatileSnapshot ?? "{}"; }
}

export function parseDisplayPreferences(raw: string): DisplayPreferences {
  try {
    const saved = JSON.parse(raw) as Partial<DisplayPreferences>;
    return {
      motion: saved.motion === "reduced" ? "reduced" : "auto",
      welcomeFlights: saved.welcomeFlights === true,
      singleKeyShortcuts: saved.singleKeyShortcuts !== false,
      shortcutScope: saved.shortcutScope === "player" || saved.shortcutScope === "off" ? saved.shortcutScope : "everywhere",
      // The retired `theme` key stays ignored; only choices made with the restored picker apply.
      siteTheme: saved.siteTheme === "dark" || saved.siteTheme === "light" || saved.siteTheme === "mono" ? saved.siteTheme : "system",
      monoGround: saved.monoGround === "white" ? "white" : "black",
    };
  } catch { return { ...defaults }; }
}

export function readDisplayPreferences(): DisplayPreferences { return parseDisplayPreferences(displayPreferencesSnapshot()); }

export function writeDisplayPreferences(change: Partial<DisplayPreferences>) {
  const next = { ...readDisplayPreferences(), ...change };
  try { localStorage.setItem(KEY, JSON.stringify(next)); volatileSnapshot = null; } catch { volatileSnapshot = JSON.stringify(next); /* Apply this tab’s choice even when persistence is blocked. */ }
  applyMotionPreference(next.motion);
  applyThemePreference(next.siteTheme, next.monoGround);
  window.dispatchEvent(new Event(DISPLAY_PREFERENCES_EVENT));
  return next;
}

/** Mirrors prefers-reduced-motion through the shared reduced-motion stylesheet rule. */
export function applyMotionPreference(motion: DisplayPreferences["motion"]) {
  if (motion === "reduced") document.documentElement.dataset.motion = "reduced";
  else delete document.documentElement.dataset.motion;
}

/** The bar of a phone browser takes the color of the page. public/theme-init.js has the same colors. */
const barColors = {
  dark: "#090b10",
  light: "#f3f5f8",
  mono: "#000000",
  "mono-white": "#ffffff",
};
function colorBrowserBar(look: keyof typeof barColors) {
  if (!document.head) return;
  let meta = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement("meta"); meta.name = "theme-color"; document.head.appendChild(meta); }
  meta.content = barColors[look];
}

const lightSystem = () => typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: light)") : null;

/** The browser's own light or dark setting applies until a theme is chosen. public/theme-init.js does the same before first paint. */
export function applyThemePreference(theme: DisplayPreferences["siteTheme"], ground: DisplayPreferences["monoGround"] = "black") {
  const shown = theme === "system" ? lightSystem()?.matches ? "light" : "dark" : theme;
  if (shown !== "dark") document.documentElement.dataset.siteTheme = shown;
  else delete document.documentElement.dataset.siteTheme;
  if (shown === "mono" && ground === "white") document.documentElement.dataset.monoGround = "white";
  else delete document.documentElement.dataset.monoGround;
  colorBrowserBar(shown === "mono" && ground === "white" ? "mono-white" : shown);
}

/** Calls back when the browser switches between light and dark, for example at sunset. */
export function watchSystemTheme(listener: () => void) {
  const system = lightSystem();
  system?.addEventListener("change", listener);
  return () => system?.removeEventListener("change", listener);
}

export function subscribeDisplayPreferences(listener: (value: DisplayPreferences) => void) {
  const update = () => listener(readDisplayPreferences());
  const storage = (event: StorageEvent) => { if (event.key === KEY || event.key === null) update(); };
  window.addEventListener(DISPLAY_PREFERENCES_EVENT, update);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(DISPLAY_PREFERENCES_EVENT, update); window.removeEventListener("storage", storage); };
}
