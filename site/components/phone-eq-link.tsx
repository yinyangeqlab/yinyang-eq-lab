"use client";
// How an EQ reaches the Android apps. YYEQ PhoneEQ takes one through Android's share list, so it opens straight from a phone's browser.
// YYEQ 5K reads the saved EQs in Sync once the phone has been linked. Neither app can be opened from another device.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ChannelMatch } from "@/lib/channel-balance";
import { channelMatchIirPreset } from "@/lib/channel-match-export";
import type { PeqFilter } from "@/lib/autoeq";
import { buildPlatformEq } from "@/lib/platform-eq-export";
import type { FinalizedVariant } from "@/lib/preference-finalize";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";

const never = () => () => {};
const canShare = () => /Android/i.test(navigator.userAgent) && typeof navigator.share === "function";
export const useAndroidShare = () => useSyncExternalStore(never, canShare, () => false);

type SharedEq = { name: string; filters: PeqFilter[]; preamp: number; match?: ChannelMatch };
export function phoneEqText({ name, filters, preamp, match }: SharedEq) {
  const preset = match && channelMatchIirPreset(match);
  const { files } = buildPlatformEq({ contents: preset ? "both" : "main", destination: "phone-eq", model: "5k", fit: { filters, preamp } as FinalizedVariant, match: preset, mainLimit: filters.length }, name);
  return files[0].text;
}

/** Shown only where it works: an Android browser with a share list. */
export function OpenInPhoneEq({ eq, className, onShared }: { eq: SharedEq; className?: string; onShared?: () => void }) {
  const [error, setError] = useState("");
  if (!useAndroidShare()) return null;
  async function share() {
    setError("");
    try { await navigator.share({ title: eq.name, text: phoneEqText(eq) }); onShared?.(); }
    catch (reason) { if (!(reason instanceof Error && reason.name === "AbortError")) setError("Your phone could not open the share list. Download the file and import it in PhoneEQ."); }
  }
  return <><button type="button" className={className} onClick={() => void share()}>Open in PhoneEQ</button>{error && <p role="status">{error}</p>}</>;
}

type Linked = { linked: { browser: string }[] } | "unavailable" | null;
export default function PhoneAppStatus({ app, saved }: { app: "phone-eq" | "qudelix"; saved: boolean }) {
  const [status, setStatus] = useState<Linked>(null);
  const onPhone = useAndroidShare();
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/companion/grants", { cache: "no-store", signal: request.signal })
      .then(async response => setStatus(response.ok ? await response.json() as Linked : "unavailable"))
      .catch(() => { if (!request.signal.aborted) setStatus("unavailable"); });
    return () => request.abort();
  }, []);
  const linked = status && status !== "unavailable" ? status.linked : [];
  const names = [...new Set(linked.map(row => row.browser).filter(Boolean))].join(", ");
  return <div className="phone-app-status" role="status">
    {status === null ? <p>Looking for your phone…</p>
      : app === "qudelix" ? linked.length
        ? <p><strong>{linked.length === 1 ? "Your phone is linked" : `${linked.length} phones are linked`}</strong>{names && ` (approved in ${names})`}. {saved ? "To load this EQ, open" : "Save this EQ, then open"} Sync in YYEQ 5K and tap Refresh.</p>
        : <p><strong>No linked phone found.</strong> Link YYEQ 5K once and your saved EQs load in the app. <a href="/account-sync">Turn on Sync</a>, then choose Open in browser in the app’s Sync tab. <a href="/android">Get the app</a></p>
      : onPhone ? <p>Choose <strong>YYEQ PhoneEQ</strong> in the list that opens. <a href="/android#phone-eq">Get the app</a></p>
        : <p>{linked.length ? <strong>Your phone is linked. </strong> : null}{saved ? "On" : "Save this EQ. Then on"} your phone, with <a href="/account-sync">Sync</a> on, open {PERSONAL_AREA_TITLE} on this site and tap <strong>Open in PhoneEQ</strong>. <a href="/android#phone-eq">Get the app</a></p>}
  </div>;
}
