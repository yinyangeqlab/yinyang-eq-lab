"use client";
// The phones linked to this account, each with its own Disconnect. It works from any of the account's browsers.
import { useCallback, useEffect, useRef, useState } from "react";

export type LinkedPhone = { id: string; app: "phone-eq" | "qudelix"; name: string; linkedAt: number | null; browser: string; active: boolean };
export type LinkedPhoneList = { linked: LinkedPhone[]; more: boolean; syncing: boolean };
const appNames = { "phone-eq": "YYEQ PhoneEQ", qudelix: "YYEQ 5K" };
const title = (phone: LinkedPhone) => phone.name || "Unnamed phone";
const linkedOn = (phone: LinkedPhone) => phone.linkedAt
  ? `Linked ${new Date(phone.linkedAt).toLocaleDateString([], { dateStyle: "medium" })}` : "Link date not recorded";

export default function LinkedPhones() {
  const [list, setList] = useState<LinkedPhoneList | "signed-out" | "unavailable" | null>(null);
  const [asking, setAsking] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState(""), [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null), keep = useRef<HTMLButtonElement>(null), kept = useRef("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/companion/grants", { cache: "no-store", signal });
      setList(response.ok ? await response.json() as LinkedPhoneList : response.status === 401 || response.status === 403 ? "signed-out" : "unavailable");
    } catch { if (!signal?.aborted) setList("unavailable"); }
  }, []);
  useEffect(() => { const request = new AbortController(); const start = setTimeout(() => void load(request.signal), 0); return () => { clearTimeout(start); request.abort(); }; }, [load]);
  // Opening the question moves focus into it. Keeping the phone returns focus to its Disconnect button.
  useEffect(() => {
    if (asking) keep.current?.focus();
    else if (kept.current) { document.querySelector<HTMLButtonElement>(`[data-phone="${kept.current}"]`)?.focus(); kept.current = ""; }
  }, [asking]);

  async function disconnect(phone: LinkedPhone) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/companion/grants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "disconnect-phone", id: phone.id }) });
      // Another browser may have removed it first. The result is the same.
      if (!response.ok && response.status !== 404) throw Error();
      setNote(`${title(phone)} disconnected.`); setAsking("");
      await load(); heading.current?.focus();
    } catch { setError(`${title(phone)} is still linked. Check your connection and try again.`); }
    finally { setBusy(false); }
  }
  return <section className="linked-phones" aria-labelledby="linked-phones-title">
    <h2 id="linked-phones-title" ref={heading} tabIndex={-1}>Linked phones</h2>
    <p role="status">{note}</p>
    {list === null ? <p>Loading your phones…</p>
      : list === "signed-out" ? <p>To see your phones, open <a href="/account-sync">Sync &amp; devices</a> and sign in to your Sync account.</p>
      : list === "unavailable" ? <><p role="alert">Your phones could not be loaded.</p><button type="button" onClick={() => { setList(null); void load(); }}>Try again</button></>
      : !list.linked.length ? <p>No phones are linked to this account.</p>
      : <><ul>{list.linked.map(phone => <li key={phone.id}>
        <div className="linked-phone">
          <div><strong>{title(phone)}</strong>
            <small>{appNames[phone.app]} · {linkedOn(phone)}</small>
            <small>Approved in {phone.browser === "Unnamed device" ? "an unnamed browser" : phone.browser}{phone.active ? "" : ". Paused while Sync is off"}</small></div>
          {asking !== phone.id && <button type="button" aria-label={`Disconnect ${title(phone)}, ${appNames[phone.app]}`} disabled={busy}
            data-phone={phone.id} onClick={() => { setNote(""); setError(""); setAsking(phone.id); }}>Disconnect</button>}
        </div>
        {asking === phone.id && <div className="linked-phone-confirm" role="group" aria-labelledby={`disconnect-${phone.id}`}>
          <p id={`disconnect-${phone.id}`}>Disconnect <strong>{title(phone)}</strong> from {appNames[phone.app]}? EQs already saved on the phone stay there. Your other phones stay linked.</p>
          {error && <p role="alert">{error}</p>}
          <div className="approval-actions">
            <button type="button" disabled={busy} onClick={() => void disconnect(phone)}>{busy ? "Disconnecting…" : `Disconnect ${title(phone)}`}</button>
            <button type="button" ref={keep} disabled={busy} onClick={() => { kept.current = phone.id; setAsking(""); }}>Keep linked</button>
          </div>
        </div>}
      </li>)}</ul>
      {list.more && <p>Showing the 100 newest. Disconnect phones you no longer use to see the rest.</p>}</>}
  </section>;
}
