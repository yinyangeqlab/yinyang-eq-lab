// Whether this browser can open a listening test. "ready": it has a listening session. "open": anyone can
// start one with one press. "invite": the site is invitation-only, so the visitor signs in instead.
// "retry": a required check failed, was rate-limited, returned something unreadable or took too long. That says
// nothing about the session or the site's access mode, so the visitor gets Try again rather than Continue or Sign in.
export type ListenSession = "ready" | "open" | "invite" | "retry";

/** How long the checks may take together before the visitor is offered Try again. */
export const LISTEN_SESSION_TIMEOUT_MS = 10_000;

export async function listenSession(fetcher: typeof fetch = fetch, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ListenSession> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  options.signal?.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, options.timeoutMs ?? LISTEN_SESSION_TIMEOUT_MS);
  try {
    // Only a listening session counts. /api/my-data also answers a data-management session, which outlives
    // listening access, so it would open a test whose requests are then refused.
    const probe = await fetcher("/api/listen-session", { cache: "no-store", signal: controller.signal });
    if (probe.ok) return "ready";
    if (probe.status !== 401) return "retry";
    // A 401 means "no listening session". Which way in depends on the access mode, so that check has to succeed
    // too: a failed or unreadable answer must not open the Continue path on an invitation-only site.
    const invites = await fetcher("/api/invite-system", { cache: "no-store", signal: controller.signal });
    if (!invites.ok) return "retry";
    const body = await invites.json() as { enabled?: unknown } | null;
    if (!body || typeof body.enabled !== "boolean") return "retry";
    return body.enabled ? "invite" : "open";
  } catch {
    return "retry";
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", stop);
  }
}
