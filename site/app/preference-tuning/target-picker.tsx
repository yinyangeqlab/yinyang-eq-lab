"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, ListFilter } from "lucide-react";
import { FIRST_TARGET_ID, recommendedTuningTargets } from "@/lib/tuning-target-options";
import { byTitle, searchScore } from "@/lib/search";
import "./target-picker.css";

type TargetOption = { submittedBy?: string; id: string; name: string; creator: string; rank?: number; privateCopy?: boolean };
const sorts = { name: "A–Z", reverse: "Z–A", personal: "Personal ranking", rank: "Community ranking" };
const UNAVAILABLE = "Ranking unavailable. Showing A–Z.";
type SortOrder = keyof typeof sorts;
export type TargetRanking = { rows: { id: string; rank: number }[]; earlier: boolean; /** It could not be loaded. */ failed?: boolean };
type PersonalRanks = ReturnType<typeof import("@/lib/companion-personal-ranks").companionPersonalRankings>;


const sameTarget = (a: TargetOption, b: TargetOption) => a.id === b.id;

export default function TuningTargetPicker({ targets, selected, onSelect, inputId = "tuning-target-search", measurementId, ranking }: {
  targets: readonly TargetOption[];
  selected: TargetOption | null;
  inputId?: string;
  measurementId?: string;
  ranking?: TargetRanking;
  onSelect: (id: string) => void;
}) {
  const [sort, setSort] = useState<SortOrder>("name");
  const [personal, setPersonal] = useState<PersonalRanks>([]);
  const [community, setCommunity] = useState<TargetRanking>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const needsCommunity = !ranking && !targets.some(t => t.rank);
  // Only Guided lacks the editor's shared leaderboard. Read it on demand.
  useEffect(() => {
    if (sort !== "personal" && (sort !== "rank" || !needsCommunity)) return;
    const job = new AbortController();
    async function refresh() {
      try {
        if (sort === "personal") {
          const [{ companionPersonalRankings }, { PERSONAL_KEY }] = await Promise.all([
            import("@/lib/companion-personal-ranks"), import("@/lib/personal-shootout")
          ]);
          if (job.signal.aborted) return;
          const runs = JSON.parse(localStorage.getItem(PERSONAL_KEY) ?? "[]");
          setPersonal(companionPersonalRankings(runs));
        } else {
          const response = await fetch("/api/research?view=tuning", { cache: "no-store", signal: job.signal });
          if (!response.ok) throw Error();
          const data = await response.json() as TargetRanking;
          if (!Array.isArray(data?.rows)) throw Error();
          if (!job.signal.aborted) setCommunity(data);
        }
        if (!job.signal.aborted) setError("");
      } catch {
        if (!job.signal.aborted) {
          setError(UNAVAILABLE);
          setPersonal([]); setCommunity(undefined);
        }
      } finally { if (!job.signal.aborted) setLoading(false); }
    }
    void refresh();
    const changed = (e: StorageEvent) => { if (!e.key || e.key === "target-lab-personal-shootouts-v1") void refresh(); };
    if (sort === "personal") window.addEventListener("storage", changed);
    return () => { job.abort(); window.removeEventListener("storage", changed); };
  }, [sort, needsCommunity]);
  const source = ranking ?? community;
  const run = useMemo(() => {
    const matching = personal.filter(row => targets.some(t => Object.hasOwn(row.positions, t.id)));
    return matching.find(row => row.measurementId === measurementId) ?? matching[0];
  }, [personal, targets, measurementId]);
  const ranks = useMemo(() => {
    if (sort === "personal") return new Map(Object.entries(run?.positions ?? {}));
    if (sort === "rank") return new Map(source ? source.rows.map(row => [row.id, row.rank]) : targets.map(row => [row.id, row.rank]));
    return new Map<string, number>();
  }, [sort, source, targets, run]);
  const targetLabel = (row: TargetOption) => ranks.get(row.id) !== undefined ? `#${ranks.get(row.id)} · ${row.name}` : row.name;
  const ranked = sort === "rank" || sort === "personal";
  const status = !ranked ? "" : loading ? "Loading ranking…" : error || (sort === "rank" && source?.failed ? UNAVAILABLE : "") ||
    (!targets.some(row => ranks.get(row.id)) ? (sort === "personal" ? "No saved tournament matches. Showing A–Z." : "No community ranks yet. Showing A–Z.")
      : sort === "personal" ? "Personal · " + run?.label : source?.earlier ? "Earlier community ranking" : "Community ranking");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open && document.activeElement === input.current) input.current?.select();
  }, [open]);
  const ordered = useMemo(() => [...targets].sort((a, b) =>
    (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity) ||
    byTitle(a.name, b.name, sort === "reverse") || byTitle(a.creator, b.creator)
  ), [targets, ranks, sort]);
  const matches = useMemo(() => query === null ? ordered : ordered.filter(row =>
    searchScore(query, [row.name, row.creator, row.submittedBy ?? ""]) >= 0
  ), [ordered, query]);

  return <div className="pt-target-tools">
    <div className="pt-target-picker">
      <label htmlFor={inputId}>Search targets</label>
      <Combobox.Root<TargetOption>
        items={ordered}
        filteredItems={matches}
        value={selected}
        inputValue={query ?? (selected ? targetLabel(selected) : "")}
        open={open}
        onOpenChange={next => {
          setOpen(next);
          if (!next) setQuery(null);
        }}
        onInputValueChange={(value, event) => {
          if (event.reason === "input-change") {
            setQuery(value);
            setOpen(true);
          }
        }}
        onValueChange={row => { if (row) onSelect(row.id); }}
        itemToStringLabel={targetLabel}
        isItemEqualToValue={sameTarget}
        autoHighlight
      >
        <div className="pt-target-input" ref={anchor}>
          <Combobox.Input ref={input} id={inputId} type="search" placeholder="Name or source" autoComplete="off" spellCheck={false}
            onFocus={event => event.currentTarget.select()}
            onKeyDown={event => {
              if (event.key !== "Tab" || !open) return;
              setOpen(false);
              setQuery(null);
            }}
            onClick={event => { if (!open) event.currentTarget.select(); }} />
          <Combobox.Trigger className="pt-target-trigger" aria-label="Show targets" tabIndex={-1}><ChevronDown size={16} aria-hidden="true"/></Combobox.Trigger>
        </div>
        <Combobox.Portal>
          <Combobox.Positioner className="pt-target-positioner" anchor={anchor} side="bottom" align="start" sideOffset={4}
            collisionAvoidance={{ side: "none", align: "none", fallbackAxisSide: "none" }}>
            <Combobox.Popup className="pt-target-popup">
              <Combobox.Empty className="pt-target-empty">No matching targets</Combobox.Empty>
              <Combobox.List className="pt-target-options" aria-label="Target curves">
                {(row: TargetOption) => <Combobox.Item key={row.id} value={row} className="pt-target-option">
                  <span>{targetLabel(row)}{(row.creator || row.privateCopy) && <small>{[row.creator, row.submittedBy && "via @"+row.submittedBy, row.privateCopy && "Private copy"].filter(Boolean).join(" · ")}</small>}</span>
                  <Combobox.ItemIndicator><Check size={16} aria-hidden="true"/></Combobox.ItemIndicator>
                </Combobox.Item>}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
    <div className="pt-target-sort">
      <span aria-hidden="true">Sort</span>
      <Menu.Root modal={false}>
        <Menu.Trigger className="pt-target-sort-button" aria-label={`Sort targets. Current order: ${sorts[sort]}`} title={sorts[sort]}>
          <ListFilter size={18} aria-hidden="true"/><span>{sort === "personal" ? "Mine" : sort === "rank" ? "Global" : sorts[sort]}</span>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="pt-menu-positioner" align="end" sideOffset={5}>
            <Menu.Popup className="pt-option-menu">
              <Menu.RadioGroup value={sort} onValueChange={next => {
                if (next === sort) return;
                setError("");
                setLoading(next === "personal" || (next === "rank" && needsCommunity));
                setSort(next);
              }} aria-label="Sort targets">
                {(Object.keys(sorts) as SortOrder[]).map(value =>
                  <Menu.RadioItem key={value} value={value} closeOnClick>
                    <Menu.RadioItemIndicator><Check size={14} aria-hidden="true"/></Menu.RadioItemIndicator>{sorts[value]}
                  </Menu.RadioItem>)}
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
    {status && <small className="pt-sort-status" role="status">{status}</small>}
  </div>;
}

export function RecommendedStarts({type, first, targets, selected, onSelect}: {
  type: "ie" | "oe";
  /** The target this page starts on, which leads the row. */
  first?: string;
  targets: readonly {id:string; name:string}[];
  selected: string;
  onSelect: (id:string) => void;
}) {
  const choices = recommendedTuningTargets(type, first).flatMap(option => {
    const row = targets.find(t => t.id === option.id) ?? targets.find(t => t.name === option.name);
    if (!row) return [];
    const short = option.id === FIRST_TARGET_ID ? "YinYang II" : option.name.startsWith("Harman") ? "Harman" : "Diamond";
    return <button key={row.id} type="button" title={row.name} aria-label={option.name}
      aria-pressed={selected === row.id} onClick={() => onSelect(row.id)}>
      <span>{option.name}</span><span>{short}</span>
    </button>;
  });
  return choices.length ? <div className="pt-starts" role="group" aria-label="Recommended Start">
    <span>Recommended Start</span>
    {choices}
  </div> : null;
}
