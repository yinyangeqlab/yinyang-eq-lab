// One contract for opted-in activity monitoring, shared by the browser (site/components/privacy-events.tsx),
// the server (site/app/api/activity/route.ts) and the owner panel (handoff 2026-12-11, phase 4).
// Scope is the privacy notice's "first-party page visits, the Tournament tab, test mode, whether a test is
// active, and event times". No new identifiers or event types. Dependency-free.

/** Pages that record visits and heartbeats. /listen is where tests run since update250. */
export const ACTIVITY_ROUTES = [
  "/",
  "/home",
  "/listen",
  "/shootout",
  "/preference-tuning",
  "/personal-tuning",
  "/music-library",
  "/my-data",
  "/privacy",
  "/curve-credits"
] as const;

/** Pages deliberately not recorded, and why. Anything not in ACTIVITY_ROUTES is not recorded. */
export const ACTIVITY_EXCLUSIONS: Readonly<Record<string, string>> = {
  "/ear-tuning": "The browser listed it but the server never accepted it, so it was never recorded. Kept out rather than starting to collect it.",
  "/preference-tuning/quick": "Added in update266; collecting visits here needs its own decision.",
  "/preference-tuning/guided": "Guided tuning is a local prototype; not recorded.",
  "/community-preferences": "Community has its own separate permission; not part of activity monitoring.",
  "/you": "Account and data pages beyond My Data are not recorded.",
  "/sync": "Sync linking pages are not recorded.",
  "/account-sync": "Sync linking pages are not recorded.",
};

export const ACTIVITY_EVENT_TYPES = ["page_view", "heartbeat", "shootout_tab", "test_started", "test_ended"] as const;
export const ACTIVITY_TABS = ["shootout", "rankings", "music", "upload", "measurements", "profile"] as const;
/** The only page with Tournament tabs. A tab, or a shootout_tab event, from any other page is refused or dropped. */
export const TAB_ROUTE = "/shootout";
/** Test modes that can report an active test: the Blind and Open session (use-blind-open-session.tsx). */
export const ACTIVITY_TEST_MODES = ["blind", "bring", "open"] as const;
/** Pages where a test can be active. Elsewhere testActive is always false, whatever the browser sends. */
export const ACTIVITY_TEST_ROUTES = ["/listen"] as const;
/** What the panel may claim. */
export const ACTIVITY_COVERAGE = "An active test is reported only while a Blind or Open comparison is ready on the Compare page, in a visible tab, with no setup, data choices or sound check sheet over it, and never for a private test. A hidden tab or an open sheet pauses it (no end is sent, and heartbeats stop or report no test); leaving the comparison ends it. Personal tests, previews, loading, tuning screens and pages that only show saved results never report one.";

export function isActivityRoute(route: unknown): route is (typeof ACTIVITY_ROUTES)[number] {
  return typeof route === "string" && (ACTIVITY_ROUTES as readonly string[]).includes(route);
}
export type ActivityTestMode = (typeof ACTIVITY_TEST_MODES)[number];
export type ActivityTab = (typeof ACTIVITY_TABS)[number];
export type ActivityEventType = (typeof ACTIVITY_EVENT_TYPES)[number];
export type Lifecycle = "test_started" | "test_ended";
const isTestMode = (mode: unknown): mode is ActivityTestMode => typeof mode === "string"
  && (ACTIVITY_TEST_MODES as readonly string[]).includes(mode);
const isTestRoute = (route: string) => (ACTIVITY_TEST_ROUTES as readonly string[]).includes(route);

/** Whether a comparison is running, and in which mode. Active needs a supported mode; inactive has no mode. */
export type RunningTest = { active: boolean; mode: ActivityTestMode | null };
const idle: RunningTest = { active: false, mode: null };
let running: RunningTest = idle;
let shownTab: ActivityTab | null = null;

/**
 * What the Listen screen shows, from its own state. `comparisonPhase` turns it into one of three phases:
 * running: a ready Blind or Open comparison, in a visible tab, with nothing blocking it, not a private test.
 * paused: the same comparison, but the tab is hidden or a sheet (setup, data choices, sound check) covers it.
 * none: anything else (not ready, loading, a preview of another mode, an ended session, a private test).
 */
export type ComparisonScreen = {
  ready: boolean;
  allowed: boolean;
  startingOtherMode: boolean;
  sessionOver: boolean;
  privateTest: boolean;
  blockingSheet: boolean;
  visible: boolean
};
export type ComparisonPhase = "none" | "paused" | "running";
export function comparisonPhase(screen: ComparisonScreen): ComparisonPhase {
  if (!screen.ready || !screen.allowed || screen.startingOtherMode || screen.sessionOver || screen.privateTest) return "none";
  return screen.blockingSheet || !screen.visible ? "paused" : "running";
}

/**
 * The Listen screen's own state, mapped to ComparisonScreen (without visibility, which the hook adds). This is the
 * derivation the screen uses (site/components/listen/blind-open-listen.tsx), kept here so checks run the same code.
 * Blocking sheets: the headphone setup sheet, the "After this pair" sheet, the data choices sheet and the sound check.
 */
export type ListenScreenState = {
  ready: boolean;
  allowed: boolean;
  previewOfOtherMode: boolean;
  open: boolean;
  sessionExpired: boolean;
  sessionFinished: boolean;
  sharedAdmin: boolean;
  setupSheetOpen: boolean;
  afterPairSheetOpen: boolean;
  dataChoicesSheetOpen: boolean;
  soundCheckShown: boolean
};
export function listenComparisonScreen(s: ListenScreenState): Omit<ComparisonScreen, "visible"> {
  return {
    ready: s.ready,
    allowed: s.allowed,
    startingOtherMode: s.previewOfOtherMode,
    sessionOver: !s.open && (s.sessionExpired || s.sessionFinished),
    privateTest: s.sharedAdmin,
    blockingSheet: s.setupSheetOpen || s.afterPairSheetOpen || s.dataChoicesSheetOpen || s.soundCheckShown
  };
}

/** The tracked test: its mode, and whether a start was sent for it (only then is an end sent). */
export type TrackedTest = { phase: ComparisonPhase; mode: ActivityTestMode | null; started: boolean };
const untracked: TrackedTest = { phase: "none", mode: null, started: false };
let tracked: TrackedTest = untracked;

/**
 * Lifecycle events for a phase change. A start is sent the first time a test is actually running (so a tab loaded
 * in the background, or a comparison behind a sheet, sends nothing); pausing sends nothing; resuming a started test
 * sends nothing; a mode change ends the started test (and starts the next if it is running); reaching none ends it.
 */
export function phaseEvents(before: TrackedTest, phase: ComparisonPhase, mode: unknown): { tracked: TrackedTest; events: Lifecycle[] } {
  const nextMode = phase !== "none" && isTestMode(mode) ? mode : null;
  const effective: ComparisonPhase = nextMode ? phase : "none";
  const events: Lifecycle[] = [];
  let started = before.started;
  if (started && (effective === "none" || nextMode !== before.mode)) { events.push("test_ended"); started = false; }
  if (effective === "running" && !started) { events.push("test_started"); started = true; }
  return { tracked: { phase: effective, mode: nextMode, started }, events };
}

/**
 * Who reports the comparison. The Listen screen registers while mounted, and each report is announced, so the
 * heartbeat sent when a tab becomes visible can wait for the screen to publish its resumed state.
 */
let reporters = 0;
const reportListeners = new Set<() => void>();
export function registerComparisonReporter(): () => void {
  reporters++;
  let registered = true;
  return () => { if (registered) { registered = false; reporters--; } };
}
export function comparisonReporters() { return reporters; }
export function onComparisonReport(listener: () => void): () => void {
  reportListeners.add(listener);
  return () => { reportListeners.delete(listener); };
}

/** Called by the Listen screen with its current phase and mode; returns the lifecycle events to send. */
export function reportComparison(phase: ComparisonPhase, mode: unknown): Lifecycle[] {
  const next = phaseEvents(tracked, phase, mode);
  tracked = next.tracked;
  running = tracked.phase === "running" && tracked.mode ? { active: true, mode: tracked.mode } : idle;
  for (const listener of [...reportListeners]) listener();
  return next.events;
}

/** Normalize first, so an inactive report never differs from the stored idle state only by its mode. */
export function normalizeRunningTest(next: { active: unknown; mode: unknown }): RunningTest {
  const active = next.active === true && isTestMode(next.mode);
  return active ? { active, mode: next.mode as ActivityTestMode } : idle;
}

/**
 * Called by the Listen screen with whether a Blind or Open comparison is on screen, ready and running, and not a
 * private test. Returns the lifecycle events to send. A pair saved in storage, a restored pair behind setup or a
 * failed load, and any other page never count.
 */
export function reportRunningTest(next: { active: unknown; mode: unknown }): Lifecycle[] {
  const normalized = normalizeRunningTest(next);
  return reportComparison(normalized.active ? "running" : "none", normalized.mode);
}
/** Called when the Listen screen unmounts: ends a started test, paused or not. */
export function clearRunningTest(): Lifecycle[] { return reportComparison("none", null); }
export function runningTest(): RunningTest { return running; }
/** The Tournament tab shown by the old page's session, reported separately from whether a test is running. */
export function reportShownTab(tab: unknown) {
  shownTab = typeof tab === "string" && (ACTIVITY_TABS as readonly string[]).includes(tab) ? tab as ActivityTab : null;
}

/**
 * The body for one event, from the page and the running test only, or null when the event must not be sent:
 * lifecycle events off the Listen page, and a start without a running test. An end is always inactive.
 */
export function activityEvent(sessionId: string, eventType: ActivityEventType, route: string, test: RunningTest = running, tab: ActivityTab | null = shownTab) {
  const onTestRoute = isTestRoute(route);
  if ((eventType === "test_started" || eventType === "test_ended") && !onTestRoute) return null;
  // The Tournament tab exists only on the old Shootout page, and only a known tab is reported.
  if (eventType === "shootout_tab" && (route !== TAB_ROUTE || !tab)) return null;
  if (eventType === "test_started" && !test.active) return null;
  const active = onTestRoute && test.active && eventType !== "test_ended";
  return {
    sessionId,
    eventType,
    route,
    shootoutTab: route === TAB_ROUTE ? tab ?? undefined : undefined,
    testMode: active ? test.mode ?? undefined : undefined,
    testActive: active
  };
}

/**
 * The server rule for one event: null when the combination is impossible and must be refused, otherwise what to
 * store. Lifecycle events come only from the Listen page; a start needs an active test with a supported mode; an
 * active claim needs a supported mode; an end is stored inactive. An old client claiming a test on another page is
 * stored as no test, as before.
 */
export function storedTestState(body: { eventType: string; route: string; testActive?: unknown; testMode?: unknown }): { testActive: 0 | 1; testMode: ActivityTestMode | null } | null {
  const onTestRoute = isTestRoute(body.route), claimed = body.testActive === true, mode = isTestMode(body.testMode) ? body.testMode : null;
  const lifecycle = body.eventType === "test_started" || body.eventType === "test_ended";
  if (lifecycle && !onTestRoute) return null;
  if (body.eventType === "shootout_tab" && body.route !== TAB_ROUTE) return null;
  if (body.eventType === "test_started" && !(claimed && mode)) return null;
  if (body.eventType === "test_ended") return { testActive: 0, testMode: null };
  if (onTestRoute && claimed && !mode) return null;
  return onTestRoute && claimed && mode ? { testActive: 1, testMode: mode } : { testActive: 0, testMode: null };
}

/**
 * The server rule for the tab: stored only on the Shootout page and only when it is a known tab. A shootout_tab
 * event must carry one (null means refuse); any other event elsewhere has its tab dropped.
 */
export function storedTab(body: { eventType: string; route: string; shootoutTab?: unknown }): { tab: ActivityTab | null } | null {
  const tab = body.route === TAB_ROUTE && typeof body.shootoutTab === "string"
    && (ACTIVITY_TABS as readonly string[]).includes(body.shootoutTab)
    ? body.shootoutTab as ActivityTab
    : null;
  if (body.eventType === "shootout_tab" && !tab) return null;
  return { tab };
}
