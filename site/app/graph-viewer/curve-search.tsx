"use client";
// A search box for the page's targets and saved EQs. It looks and works like the headphone search beside it.
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { keepSearchFocus } from "@/components/headphone-picker";
import { searchRows } from "@/lib/search";

export type SearchGroup = { title: string; rows: { id: string; name: string; detail: string; /** Already on the graph. */ added: boolean }[] };

export default function CurveSearch({ label, groups, onPick }: { label: string; groups: SearchGroup[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const host = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), results = useId();
  // Without a search the lists keep their own order, with the listener's own first.
  const found = useMemo(() => open ? groups.map(group => ({ ...group, rows: query.trim() ? searchRows(group.rows, query, row => [row.name, row.detail]) : group.rows })).filter(group => group.rows.length > 0) : [], [groups, open, query]);
  const options = () => [...host.current?.querySelectorAll<HTMLElement>("[data-measurement-option]") ?? []];
  function keys(event: KeyboardEvent) {
    if (event.key === "Escape" && open) { event.preventDefault(); input.current?.focus(); setOpen(false); setQuery(""); return; }
    const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    if (!open) { setOpen(true); return; }
    const rows = options(), next = rows.indexOf(document.activeElement as HTMLElement) + by;
    if (next < 0) input.current?.focus(); else rows[Math.min(next, rows.length - 1)]?.focus();
  }
  return <div className="measurement-picker"><div className="headphone-search" ref={host} onKeyDown={keys} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery(""); } }}>
    <input ref={input} type="search" aria-label={label} aria-controls={open ? results : undefined} autoComplete="off" spellCheck={false} placeholder={label} value={query}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); }}/>
    {open && <div id={results} className="headphone-search-results" role="region" aria-label={`${label} results`} onMouseDown={keepSearchFocus}>
      {found.map(group => [<strong key={group.title}>{group.title}</strong>, ...group.rows.map(row => <button type="button" data-measurement-option key={row.id} aria-disabled={row.added || undefined}
        onClick={() => { if (row.added) return; input.current?.focus(); setOpen(false); setQuery(""); onPick(row.id); }}><b>{row.name}</b><small>{row.added ? "On the graph" : row.detail}</small></button>)])}
      {!found.length && <p role="status">No matches. Try a shorter name.</p>}
    </div>}
  </div></div>;
}
