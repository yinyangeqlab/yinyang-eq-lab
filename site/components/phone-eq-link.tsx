"use client";
// How an EQ reaches the Android apps. YYEQ PhoneEQ takes one through Android's share list, so it opens straight from a phone's browser.
// Once linked, YYEQ 5K reads saved EQs in Sync and PhoneEQ reads them in its Library. Neither app can be opened from another device.
import { useEffect, useState, useSyncExternalStore } from "react";
import { phoneEqText, type SharedEq } from "@/lib/phone-eq-text";
import { readEarSetup } from "@/lib/ear-setup";
import type { LinkedPhone, LinkedPhoneList } from "./linked-phones";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";

const never = () => () => {};
const canShare = () => /Android/i.test(navigator.userAgent) && typeof navigator.share === "function";
export const useAndroidShare = () => useSyncExternalStore(never, canShare, () => false);

/** Shown only where it works: an Android browser with a share list. */
export function OpenInPhoneEq({ eq, className, onShared }: { eq: SharedEq; className?: string; onShared?: () => void }) {
  const [error, setError] = useState("");
  if (!useAndroidShare()) return null;
  async function share() {
    setError("");
    try { await navigator.share({ title: eq.name, text: phoneEqText(eq, readEarSetup()) }); onShared?.(); }
    catch (reason) { if (!(reason instanceof Error && reason.name === "AbortError")) setError("Your phone could not open the share list. Download the file and import it in PhoneEQ."); }
  }
  return <><button type="button" className={className} onClick={() => void share()}>Open in PhoneEQ</button>{error && <p role="status">{error}</p>}</>;
}

const phones = (linked: LinkedPhone[]) => {
  const names = [...new Set(linked.map(phone => phone.name).filter(Boolean))].join(", ");
  if (linked.length > 1) return ` on ${linked.length} phones${names && ` (${linked.every(phone => phone.name) ? "" : "including "}${names})`}`;
  return names ? ` on ${names}` : linked[0].browser !== "Unnamed device" ? ` (approved in ${linked[0].browser})` : "";
};
export default function PhoneAppStatus({ app, saved }: { app: "phone-eq" | "qudelix"; saved: boolean }) {
  const [status, setStatus] = useState<LinkedPhoneList | "unavailable" | null>(null);
  const onPhone = useAndroidShare();
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/companion/grants", { cache: "no-store", signal: request.signal })
      .then(async response => setStatus(response.ok ? await response.json() as LinkedPhoneList : "unavailable"))
      .catch(() => { if (!request.signal.aborted) setStatus("unavailable"); });
    return () => request.abort();
  }, []);
  // A phone gets this EQ only while this browser and the one that approved it are syncing.
  const linked = status && status !== "unavailable" && status.syncing ? status.linked.filter(phone => phone.app === app && phone.active) : [];
  const manage = <a href="/companion-link">Manage phones</a>;
  return <div className="phone-app-status" role="status">
    {status === null ? <p>Looking for your phone…</p>
      : app === "qudelix" ? linked.length
        ? <p><strong>YYEQ 5K is linked</strong>{phones(linked)}. {saved ? "To load this EQ, open" : "Keep a copy of this EQ, then open"} Sync in YYEQ 5K and tap Refresh. {manage}</p>
        : <p><strong>No linked phone found.</strong> Link YYEQ 5K once and your saved EQs load in the app. <a href="/account-sync">Turn on Sync</a>, then choose Open in browser in the app’s Sync tab. <a href="/android">Get the app</a></p>
      : linked.length
        ? <p><strong>PhoneEQ is linked</strong>{phones(linked)}. {saved ? "Open" : "Keep a copy of this EQ, then open"} PhoneEQ on your phone to find it in Library. {manage}</p>
      : onPhone ? <p>Choose <strong>YYEQ PhoneEQ</strong> in the list that opens. <a href="/android#phone-eq">Get the app</a></p>
        : <p>{saved ? "On" : "Keep a copy of this EQ. Then on"} your phone, with <a href="/account-sync">Sync</a> on, open {PERSONAL_AREA_TITLE} on this site and tap <strong>Open in PhoneEQ</strong>. <a href="/android#phone-eq">Get the app</a></p>}
  </div>;
}
