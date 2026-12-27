"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { copyText, embedSnippet, forgetShootout, readSaved, SAVED_LIMIT, saveShootout, siteOrigin, TARGET_COLORS, type SavedShootout } from "@/components/embed-common";
import "./embed-shootout.css";
import "./embed-manage.css";

type Choice = { id: string; name: string; credit: string; license: string };
type Created = { id: string; manageKey: string };
const NOTHING_COPIED = { field: "", text: "" };

export default function EmbedCreate() {
  const [targets, setTargets] = useState<Choice[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [limits, setLimits] = useState({ min: 2, max: 4 });
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState("Which Sounds Better?");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Created | null>(null);
  const [saved, setSaved] = useState<SavedShootout[]>([]);
  const [removed, setRemoved] = useState<{ item: SavedShootout; place: number } | null>(null);
  const [savedStatus, setSavedStatus] = useState("");
  const [copied, setCopied] = useState(NOTHING_COPIED);
  const [keySaved, setKeySaved] = useState(false);
  const createdHeading = useRef<HTMLHeadingElement>(null), pickHeading = useRef<HTMLHeadingElement>(null), retry = useRef<HTMLButtonElement>(null);
  const focusNext = useRef("");
  const origin = siteOrigin();

  const loadTargets = useCallback(() => {
    const failed = (reason: string) => { setLoadError(reason); setLoadFailed(true); };
    fetch("/api/embed-shootouts").then(async response => {
      const body = await response.json().catch(() => ({})) as { targets?: Choice[]; min?: number; max?: number; error?: string };
      if (!response.ok || !body.targets) { failed(body.error || "Targets could not be loaded."); return; }
      if (retry.current && document.activeElement === retry.current) pickHeading.current?.focus();
      setTargets(body.targets); setLimits({ min: body.min ?? 2, max: body.max ?? 4 }); setLoadFailed(false);
    }).catch(() => failed("Targets could not be loaded. Check your connection."));
  }, []);
  useEffect(() => { queueMicrotask(() => setSaved(readSaved())); loadTargets(); }, [loadTargets]);

  // The form is gone once the shootout exists, and the keyboard focus with it.
  useEffect(() => { if (created) createdHeading.current?.focus(); }, [created]);
  // A pressed Remove or Undo is gone afterwards.
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = "";
  }, [saved]);

  const toggle = (id: string) => setPicked(current => current.includes(id)
    ? current.filter(item => item !== id)
    : current.length < limits.max ? [...current, id] : current);

  async function create() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/embed-shootouts",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, targetIds: picked }) }
      );
      const body = await response.json().catch(() => ({})) as Created & { error?: string };
      if (!response.ok) { setError(body.error || "The shootout could not be created."); return; }
      setKeySaved(saveShootout({ id: body.id, key: body.manageKey, title: title.trim() || "Blind Shootout", created: Date.now() }));
      setSaved(readSaved()); setCreated(body);
    } catch { setError("The shootout could not be created. Check your connection."); }
    finally { setBusy(false); }
  }

  function remove(item: SavedShootout, place: number) {
    forgetShootout(item.id);
    const list = readSaved();
    if (list.some(entry => entry.id === item.id)) { setSavedStatus("This browser could not change the list."); return; }
    focusNext.current = "em-undo";
    setRemoved({ item, place }); setSavedStatus(`Removed “${item.title}” from this list.`); setSaved(list);
  }
  function undoRemove() {
    if (!removed) return;
    if (!saveShootout(removed.item, removed.place)) { setSavedStatus("This browser could not change the list."); return; }
    focusNext.current = `em-saved-${removed.item.id}`;
    setRemoved(null); setSavedStatus(`“${removed.item.title}” is back in this list.`); setSaved(readSaved());
  }

  /** A field with its copy button, named like the ones on the results page. */
  const copyField = (label: string, what: string, value: string) => <>
    <div className="em-copy">
      <input readOnly value={value} aria-label={label} onFocus={event => event.currentTarget.select()} />
      <button className="es-button" type="button" onClick={async () => {
        setCopied(NOTHING_COPIED);
        setCopied({ field: what, text: await copyText(value) ? "Copied." : "Couldn’t copy automatically. Select the field and copy it manually." });
      }}>Copy {what}</button>
    </div>
    <p className="em-copy-status" role="status">{copied.field === what ? copied.text : ""}</p>
  </>;
  const resultsUrl = created ? `${origin}/s/${created.id}/results#key=${created.manageKey}` : "";
  const shareUrl = created ? `${origin}/s/${created.id}` : "";

  return <div className="em-root">
    <main className="em-wrap">
      {!created && <>
        <section className="em-card em-hero">
          <h1>Create a Blind Shootout</h1>
          <p className="es-lead">
            Pick two to four headphone targets and get one link. Anyone can open it, listen through loudness-matched A/B
            comparisons and vote. You see the combined results privately, and you decide whether the lab owner sees them
            too.
          </p>
          <ul className="em-points">
            <li><b>Works in Discord.</b> Paste the link and a preview card appears. It opens the interactive shootout in the browser.</li>
            <li><b>Embeddable.</b> You also get an iframe snippet for sites that allow it.</li>
            <li>
              <b>Anonymous.</b> No accounts, cookies or tracking IDs. Listeners send their choices and the run details explained below.
            </li>
          </ul>
        </section>

        <section className="em-card" aria-labelledby="em-pick">
          <h2 id="em-pick" ref={pickHeading} tabIndex={-1}>1. Choose {limits.min}–{limits.max} targets</h2>
          <p className="em-muted">
            Only targets with an open license (MIT or CC BY 4.0) can be shared this way, because their curve data goes
            to everyone who opens the link. Credit and license are shown to listeners at the reveal.
          </p>
          {!targets && !loadError && <p className="es-status">Loading targets…</p>}
          {targets && !targets.length && <p className="em-muted">No targets are available right now.</p>}
          {loadError && <p className="es-error" role="alert">{loadError}</p>}
          {loadFailed && <button className="es-button" type="button" ref={retry} aria-disabled={!loadError} onClick={() => {
            if (loadError) { setLoadError(""); loadTargets(); }
          }}>Try again</button>}
          <ul className="em-choices">
            {targets?.map(target => { const on = picked.includes(target.id), index = picked.indexOf(target.id); return <li key={target.id}>
            <label className={on ? "on" : ""}>
              <input type="checkbox" checked={on} onChange={() => toggle(target.id)} disabled={!on && picked.length >= limits.max} />
              <span className="em-slot" style={on ? { background: `var(--yy-mono-ground, ${TARGET_COLORS[index]})`, color: "var(--yy-mono-ink, #021012)" } : undefined}>
                {on ? index + 1 : ""}
              </span>
              <span><strong>{target.name}</strong><small>{target.credit} · {target.license}</small></span>
              {on && <span className="es-dot" data-line={index} style={{ background: "currentColor" }} aria-hidden="true" />}</label></li>; })}</ul>
        </section>

        <section className="em-card" aria-labelledby="em-title">
          <h2 id="em-title">2. Name It</h2>
          <label className="em-label" htmlFor="em-title-input">Title shown in the link preview and on the page</label>
          <input id="em-title-input" className="em-input" value={title} maxLength={80} onChange={event => setTitle(event.target.value)} />
          <p className="em-note">
            The title appears in link previews, so keep it friendly. The targets stay hidden until each listener finishes.
          </p>
          <button className="es-button es-primary" type="button" disabled={picked.length < limits.min} aria-disabled={busy} onClick={() => { if (!busy) void create(); }}>{busy ? "Creating…" : "Create shootout"}</button>
          {error && <p className="es-error" role="alert">{error}</p>}
        </section>

        <section className="em-card"><h2>What Happens to the Data</h2>
          <ul className="em-points">
            <li>
              Listeners send their A/B picks, an optional listening-setup answer and whether they peeked at curves. Time
              is kept to the hour. No IP address, cookie or account is stored.
            </li>
            <li>You get a private results link. Whoever has it can see the results, so keep it to yourself.</li>
            <li>
              Results are private by default. On your results page you can choose to share the anonymous data with the
              lab owner, and switch that off again later.
            </li>
            <li>
              Shootouts stay available for 180 days after you last open your results and are then removed. You can delete
              one any time.
            </li>
          </ul>
        </section>

        {(saved.length > 0 || removed) && <section className="em-card"><h2>Your Shootouts on This Device</h2>
          <ul className="em-saved">
            {saved.map((item, place) => <li key={item.id}>
              <a id={`em-saved-${item.id}`} href={`/s/${item.id}/results#key=${item.key}`}>{item.title}</a>
              <span>{new Date(item.created).toLocaleDateString()}</span>
              <button className="es-mini" type="button" aria-label={`Remove “${item.title}” from this list`} onClick={() => remove(item, place)}>Remove</button>
            </li>)}
          </ul>
          <p className="em-note" role="status">{savedStatus}</p>
          {removed && <button className="es-mini" id="em-undo" type="button" onClick={undoRemove}>Undo</button>}
          <p className="em-note">
            Saved only in this browser. If you clear it, you will need your private results link. Remove only takes an entry off this
            list, for example when a shootout has ended. It does not delete the shootout.
          </p>
          {saved.length >= SAVED_LIMIT && <p className="em-note">This list is full. The next shootout you create replaces the last entry.</p>}
        </section>}
      </>}

      {created && <section className="em-card em-success">
        <p className="es-eyebrow">Your shootout is live</p>
        <h1 ref={createdHeading} tabIndex={-1}>Share It.</h1>
        <div className="em-links">
          <div>
            <span className="em-label">Share link (public)</span>
            {copyField("Share link", "share link", shareUrl)}
          </div>
          <div>
            <span className="em-label">Add to a website · embed code (advanced)</span>
            {copyField("Embed code", "embed code", embedSnippet(created.id, origin))}
          </div>
          <div className="em-private">
            <span className="em-label">Private results link. Keep this to yourself.</span>
            {copyField("Private results link", "private results link", resultsUrl)}
            <p className="em-note">
              This link is the only way to see your results or delete the shootout, and it cannot be recovered. {keySaved
                ? "It is saved in this browser; bookmark it too."
                : "Browser storage could not save this key. Copy or bookmark the private results link before leaving this page."}
            </p>
            </div>
        </div>
        <div className="es-actions">
          <a className="es-button es-primary" href={`/s/${created.id}/results#key=${created.manageKey}`}>Open my results</a>
          <a className="es-button" href={`/s/${created.id}`} target="_blank" rel="noopener">Try it yourself</a>
        </div>
        <p className="em-note">
          Tip for Discord: paste the share link on its own line. Discord shows a preview card (it cannot run interactive
          embeds inside a message), and the card opens the shootout in the browser.
        </p>
      </section>}
    </main>
  </div>;
}
