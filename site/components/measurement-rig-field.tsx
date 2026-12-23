"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { MEASUREMENT_RIGS, isOverEarOnlyRig } from "@/lib/measurement-rig";
import "./measurement-rig-field.css";

type DeviceType = "ie" | "oe";

/** The rigs that match what was typed. An exact choice shows the whole list, so another can be picked. */
export function matchingRigs(text: string) {
  const query = text.trim().toLowerCase();
  if (!query || MEASUREMENT_RIGS.some(rig => rig.name.toLowerCase() === query)) return [...MEASUREMENT_RIGS];
  return MEASUREMENT_RIGS.filter(rig => `${rig.name} ${rig.about}`.toLowerCase().includes(query));
}

/** Device type and rig. The rig is a text box with a list: picking fills the box, which can still be edited. */
export default function MeasurementRigField({ type, rig, onPick }: { type?: DeviceType; rig?: string; onPick?: () => void }) {
  const firstRig = rig ?? "", firstType: DeviceType = isOverEarOnlyRig(firstRig) ? "oe" : type ?? "ie";
  const [text, setText] = useState(firstRig), [deviceType, setDeviceType] = useState<DeviceType>(firstType);
  const [open, setOpen] = useState(false), [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null), id = useId();
  const overEarOnly = isOverEarOnlyRig(text), rows = matchingRigs(text);

  // The form clears itself after saving a new measurement.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const reset = () => { setText(firstRig); setDeviceType(firstType); setOpen(false); setActive(-1); };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [firstRig, firstType]);

  function change(next: string) {
    setText(next);
    if (isOverEarOnlyRig(next)) setDeviceType("oe");
  }
  function close() { setOpen(false); setActive(-1); }
  function pick(name: string) {
    change(name);
    close();
    onPick?.();
    input.current?.focus();
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!rows.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(open && active >= 0 ? (active + step + rows.length) % rows.length : step > 0 ? 0 : rows.length - 1);
      setOpen(true);
    } else if (event.key === "Enter" && open && rows[active]) {
      event.preventDefault();
      pick(rows[active].name);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  return <>
    <label>Device type<select name="type" value={deviceType} aria-describedby={overEarOnly ? `${id}-only` : undefined} onChange={event => setDeviceType(overEarOnly || event.currentTarget.value === "oe" ? "oe" : "ie")}>
      <option value="ie" disabled={overEarOnly}>In-Ear{overEarOnly ? " (not for EarEqual BCR)" : ""}</option><option value="oe">Over-Ear</option></select></label>
    <div className="rig-field" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
      <label htmlFor={`${id}-rig`}>Measurement test equipment (rig)</label>
      <small id={`${id}-hint`}>Find this in the file creator’s notes; do not guess. Pick one or type your own.</small>
      <div className="rig-field-box">
        <input ref={input} id={`${id}-rig`} name="rig" required maxLength={120} value={text} autoComplete="off" placeholder="711, KEMAR, 5128, other…"
          role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`} aria-describedby={`${id}-hint`}
          aria-activedescendant={open && rows[active] ? `${id}-${active}` : undefined}
          onChange={event => { change(event.currentTarget.value); setActive(-1); setOpen(true); }} onClick={() => setOpen(true)} onKeyDown={keyDown}/>
        <button type="button" aria-expanded={open} aria-controls={`${id}-list`} aria-label={open ? "Hide rig list" : "Show rig list"} onClick={() => { if (open) close(); else { setOpen(true); input.current?.focus(); } }}>{open ? "Hide list" : "Show list"}</button>
        <div className="rig-field-menu" hidden={!open}>
          <ul id={`${id}-list`} role="listbox" aria-label="Rigs">{rows.map((row, index) => <li key={row.name} id={`${id}-${index}`} role="option" aria-selected={row.name === text.trim()} data-active={index === active ? "" : undefined}
            onMouseDown={event => event.preventDefault()} onClick={() => pick(row.name)}><b>{row.name}</b><span>{row.about}</span></li>)}</ul>
          {!rows.length && <p>Not in the list. It will be saved as you typed it.</p>}
        </div>
      </div>
      <p id={`${id}-only`} className="rig-field-note" role="status">{overEarOnly ? "EarEqual BCR measures over-ear headphones only, so Device type is set to Over-Ear." : ""}</p>
    </div>
  </>;
}
