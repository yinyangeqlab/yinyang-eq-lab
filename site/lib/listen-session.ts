// Whether this browser can open a listening test. "ready": it has a listening session. "open": anyone can
// start one with one press. "invite": the site is invitation-only, so the visitor signs in instead.
// "retry": the check itself failed (offline, a rate limit or a server fault), which says nothing about the
// session, so the visitor gets Try again rather than Continue or Sign in.
export type ListenSession = "ready" | "open" | "invite" | "retry";

export async function listenSession(fetcher: typeof fetch = fetch): Promise<ListenSession> {
  try {
    // Only a listening session counts. /api/my-data also answers a data-management session, which outlives
    // listening access, so it would open a test whose requests are then refused.
    const probe = await fetcher("/api/listen-session", { cache: "no-store" });
    if (probe.ok) return "ready";
    if (probe.status !== 401) return "retry";
    const invites = await fetcher("/api/invite-system", { cache: "no-store" }).then(response => response.json() as Promise<{ enabled?: boolean }>).catch(() => ({ enabled: false }));
    return invites.enabled ? "invite" : "open";
  } catch {
    return "retry";
  }
}
