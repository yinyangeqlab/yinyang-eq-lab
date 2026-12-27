"use client";
// The Listen screen: one page for the three tests. The address says which one (/listen?mode=personal|blind|open).
// Compare EQs, the fourth item in the switch, is its own page (app/eq-compare) in the same frame.
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import "@/components/kit/theme.css";
import "./listen.css";
import { Button } from "@/components/kit";
import { listenSession, type ListenSession } from "@/lib/listen-session";
import { listenModeFor, type ListenMode } from "@/lib/site-nav";
import BlindOpenListen from "./blind-open-listen";
import { ListenFrame, StageNote } from "./listen-parts";
import PersonalListen from "./personal-listen";

// This page opens without a browser session, but the tests need one (see listenSession for the states).
type Session = "checking" | "retrying" | ListenSession;

function useSession(): [Session, () => void] {
  const [session, setSession] = useState<Session>("checking");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    // A retry supersedes the earlier attempt: its requests are aborted and a late answer is ignored.
    const controller = new AbortController();
    void listenSession(fetch, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setSession(result); });
    return () => controller.abort();
  }, [attempt]);
  return [session, () => { if (session !== "retry") return; setSession("retrying"); setAttempt(value => value + 1); }];
}

/**
 * The Listen frame while the page loads or checks access: the requested mode is selected, and the stage keeps its
 * place with a short status, so nothing below it moves when the test appears. The route also renders this as its
 * loading fallback, so it is in the first response.
 */
export function ListenLoading({ mode }: { mode: ListenMode }) {
  return <ListenFrame mode={mode}><div className="yy-stage-loading" role="status"><StageNote title="Loading…"><p>Getting your listening session ready.</p></StageNote></div></ListenFrame>;
}

export default function ListenScreen() {
  const search = useSearchParams();
  const mode = listenModeFor(search.get("mode"));
  const [session, retry] = useSession();
  const retried = useRef(false);
  useEffect(() => {
    // Try again is gone once it has worked. The chosen test in the switch above the player takes the focus.
    if (retried.current && session !== "retrying" && session !== "retry" && document.activeElement === document.body) document.querySelector<HTMLElement>(".yy-listen .yy-segmented [aria-current]")?.focus();
    retried.current = session === "retrying";
  }, [session]);
  if (session === "checking") return <ListenLoading mode={mode}/>;
  if (session !== "ready") {
    const query = search.toString(), access = `/access?return_to=${encodeURIComponent(`/listen${query ? `?${query}` : ""}`)}`;
    return <ListenFrame mode={mode}>
      {(session === "retry" || session === "retrying") && <StageNote title="Couldn't Start Listening" actions={<Button weight="primary" aria-busy={session === "retrying"} onClick={retry}>{session === "retrying" ? "Loading…" : "Try again"}</Button>}>
        <p role="alert">{session === "retrying" ? "Trying again…" : "We couldn’t confirm your listening access. Your saved progress is safe. Check your connection or wait a moment, then try again."}</p>
      </StageNote>}
      {session === "open" && <StageNote title="Start Listening">
        <p>Continue to start a session in this browser. It keeps your tests and data choices together.</p>
        <form className="yy-actions" method="post" action={access}><Button type="submit" weight="primary">Continue</Button></form>
      </StageNote>}
      {session === "invite" && <StageNote title="Sign in to Listen" actions={<a className="yy-button" data-weight="primary" href={access}>Sign in</a>}>
        <p>Listening tests are open to invited listeners right now.</p>
      </StageNote>}
    </ListenFrame>;
  }
  // Blind and Open share one session, which reads the address itself and keeps it current.
  return mode === "personal" ? <PersonalListen/> : <BlindOpenListen/>;
}
