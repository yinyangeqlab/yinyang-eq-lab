"use client";
// The Listen screen: one page for the three tests. The address says which one (/listen?mode=personal|blind|open).
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import "@/components/kit/theme.css";
import "./listen.css";
import { Button } from "@/components/kit";
import { listenSession, type ListenSession } from "@/lib/listen-session";
import { listenModeFor } from "@/lib/site-nav";
import BlindOpenListen from "./blind-open-listen";
import { ListenFrame, StageNote } from "./listen-parts";
import PersonalListen from "./personal-listen";

// This page opens without a browser session, but the tests need one (see listenSession for the states).
type Session = "checking" | ListenSession;

function useSession(): [Session, () => void] {
  const [session, setSession] = useState<Session>("checking");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void listenSession().then(result => { if (live) setSession(result); });
    return () => { live = false; };
  }, [attempt]);
  return [session, () => { setSession("checking"); setAttempt(value => value + 1); }];
}

export default function ListenScreen() {
  const search = useSearchParams();
  const mode = listenModeFor(search.get("mode"));
  const [session, retry] = useSession();
  if (session !== "ready") {
    const query = search.toString(), access = `/access?return_to=${encodeURIComponent(`/listen${query ? `?${query}` : ""}`)}`;
    return <ListenFrame mode={mode}>
      {session === "retry" && <StageNote title="Couldn't start listening" actions={<Button weight="primary" onClick={retry}>Try again</Button>}>
        <p>Your saved progress is safe. Check your connection or wait a moment, then try again.</p>
      </StageNote>}
      {session === "open" && <StageNote title="Start listening">
        <p>Continue to start a session in this browser. It keeps your tests and data choices together.</p>
        <form className="yy-actions" method="post" action={access}><Button type="submit" weight="primary">Continue</Button></form>
      </StageNote>}
      {session === "invite" && <StageNote title="Sign in to listen" actions={<a className="yy-button" data-weight="primary" href={access}>Sign in</a>}>
        <p>Listening tests are open to invited listeners right now.</p>
      </StageNote>}
    </ListenFrame>;
  }
  // Blind and Open share one session, which reads the address itself and keeps it current.
  return mode === "personal" ? <PersonalListen/> : <BlindOpenListen/>;
}
