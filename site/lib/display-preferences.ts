/** Per-browser display preferences. Not in the Sync allowlist; cleared with other yinyang-* site data. */
export type DisplayPreferences = { motion: "auto" | "reduced"; welcomeFlights: boolean; singleKeyShortcuts: boolean; shortcutScope: "everywhere" | "player" | "off"; navigation: "sidebar" | "topbar"; siteTheme: "dark" | "light" };

const KEY = "yinyang-display-preferences";
export const DISPLAY_PREFERENCES_EVENT = "yinyang-display-preferences";
let volatileSnapshot: string | null = null;
const defaults: DisplayPreferences = { motion: "auto", welcomeFlights: false, singleKeyShortcuts: true, shortcutScope: "everywhere", navigation: "sidebar", siteTheme: "dark" };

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
      navigation: saved.navigation === "topbar" ? "topbar" : "sidebar",
      // The retired `theme` key stays ignored; only choices made with the restored picker apply.
      siteTheme: saved.siteTheme === "light" ? "light" : "dark",
    };
  } catch { return { ...defaults }; }
}

export function readDisplayPreferences(): DisplayPreferences { return parseDisplayPreferences(displayPreferencesSnapshot()); }

export function writeDisplayPreferences(change: Partial<DisplayPreferences>) {
  const next = { ...readDisplayPreferences(), ...change };
  try { localStorage.setItem(KEY, JSON.stringify(next)); volatileSnapshot = null; } catch { volatileSnapshot = JSON.stringify(next); /* Apply this tab’s choice even when persistence is blocked. */ }
  applyMotionPreference(next.motion);
  applyThemePreference(next.siteTheme);
  window.dispatchEvent(new Event(DISPLAY_PREFERENCES_EVENT));
  return next;
}

/** Mirrors prefers-reduced-motion through the shared reduced-motion stylesheet rule. */
export function applyMotionPreference(motion: DisplayPreferences["motion"]) {
  if (motion === "reduced") document.documentElement.dataset.motion = "reduced";
  else delete document.documentElement.dataset.motion;
}

/** Dark is the default. public/theme-init.js applies a saved light choice before first paint. */
export function applyThemePreference(theme: DisplayPreferences["siteTheme"]) {
  if (theme === "light") document.documentElement.dataset.siteTheme = "light";
  else delete document.documentElement.dataset.siteTheme;
}

export function subscribeDisplayPreferences(listener: (value: DisplayPreferences) => void) {
  const update = () => listener(readDisplayPreferences());
  const storage = (event: StorageEvent) => { if (event.key === KEY || event.key === null) update(); };
  window.addEventListener(DISPLAY_PREFERENCES_EVENT, update);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(DISPLAY_PREFERENCES_EVENT, update); window.removeEventListener("storage", storage); };
}
