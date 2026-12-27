"use client";

import { useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { GripVertical } from "lucide-react";
import {
  DEFAULT_NAMES, DEFAULT_ORDER, FIXED_PART, MAX_NAME_PRESETS, MAX_PRESET_NAME, NAME_PARTS,
  readNameSettings, sameOrder, saveNameSettings, watchNameSettings, type NameOrder, type NamePartId, type NameSettings,
} from "@/lib/export-name-settings";
import "./export-name-editor.css";

const RECOMMENDED = "recommended", CUSTOM = "custom";

/** Chooses which parts every downloaded file name holds, and in which order. `names` gives this page's next file names for the preview. */
export default function ExportNameEditor({ names }: { names: (settings: NameSettings) => string[] }) {
  const settings = useSyncExternalStore(watchNameSettings, readNameSettings, () => DEFAULT_NAMES);
  const { order, presets } = settings;
  const id = useId(), menu = useRef<HTMLSelectElement>(null), nameField = useRef<HTMLInputElement>(null);
  const [newName, setNewName] = useState(""), [message, setMessage] = useState(""), [dragged, setDragged] = useState<NamePartId>();
  const index = presets.findIndex(preset => sameOrder(preset.order, order));
  const chosen = index >= 0 ? `preset-${index}` : sameOrder(order, DEFAULT_ORDER) ? RECOMMENDED : CUSTOM;
  const preview = names(settings);

  function save(next: NameSettings, done = "") {
    setMessage(saveNameSettings(next) ? done : "This browser is not saving settings, so your choice lasts until you close the page.");
  }
  const setOrder = (next: NameOrder, done?: string) => save({ ...settings, order: next }, done);
  function move(part: NamePartId, to: number) {
    // A drag outlives a render, so it reads the newest order.
    const current = readNameSettings(), next = [...current.order], from = next.findIndex(row => row.id === part);
    if (from < 0 || to < 0 || to >= next.length || from === to) return;
    next.splice(to, 0, ...next.splice(from, 1));
    save({ ...current, order: next }, `${NAME_PARTS[part]} is now number ${to + 1} of ${order.length}.`);
  }
  /** Follows a mouse, pen or finger from the grip. Up and Down do the same from the keyboard. */
  function drag(event: ReactPointerEvent<HTMLElement>, part: NamePartId) {
    const list = event.currentTarget.closest("ol");
    if (event.button !== 0 || !list) return;
    event.preventDefault(); setDragged(part);
    const stop = new AbortController(), { signal } = stop, pointer = event.pointerId;
    const end = (next: PointerEvent) => { if (next.pointerId === pointer) { stop.abort(); setDragged(undefined); } };
    window.addEventListener("pointermove", next => {
      if (next.pointerId !== pointer) return;
      const to = [...list.children].findIndex(row => { const box = row.getBoundingClientRect(); return next.clientY >= box.top && next.clientY <= box.bottom; });
      if (to >= 0) move(part, to);
    }, { signal });
    window.addEventListener("pointerup", end, { signal }); window.addEventListener("pointercancel", end, { signal });
  }
  function savePreset() {
    const name = newName.trim();
    if (!name) { setMessage("Type a name for the preset first."); return; }
    const same = presets.findIndex(preset => preset.name === name);
    if (same < 0 && presets.length >= MAX_NAME_PRESETS) { setMessage(`You can keep ${MAX_NAME_PRESETS} presets. Delete one first.`); return; }
    const preset = { name, order };
    save({ ...settings, presets: same < 0 ? [...presets, preset] : presets.map((row, i) => i === same ? preset : row) }, `Saved the preset ${name}.`);
    setNewName("");
  }
  function deletePreset() {
    save({ ...settings, presets: presets.filter((_, i) => i !== index) }, `Deleted the preset ${presets[index].name}.`);
    // The button goes away with its preset, so the focus moves on.
    (presets.length > 1 ? menu : nameField).current?.focus();
  }
  return <details className="export-names">
    <summary>File name <span>{preview[0]}</span></summary>
    <div className="export-names-body">
      <p>Tick what you want in the name and put it in order. Every EQ, Channel Match and curve you download on this site uses it.</p>
      <ul className="export-names-preview" aria-label="Preview">{preview.map(name => <li key={name}>{name}</li>)}</ul>
      <label className="export-names-field">Preset<select ref={menu} value={chosen} onChange={event => {
        const value = event.target.value;
        setOrder(value === RECOMMENDED ? DEFAULT_ORDER : presets[Number(value.slice(7))].order);
      }}>
        <option value={RECOMMENDED}>Recommended</option>
        {presets.map((preset, i) => <option key={preset.name} value={`preset-${i}`}>{preset.name}</option>)}
        {chosen === CUSTOM && <option value={CUSTOM} disabled>Your changes, not saved</option>}
      </select></label>
      <ol className="export-names-parts">{order.map((row, i) => {
        const label = NAME_PARTS[row.id], fixed = row.id === FIXED_PART;
        return <li key={row.id} data-name-part={row.id} data-dragged={dragged === row.id ? "" : undefined}>
          <span className="export-names-grip" aria-hidden="true" onPointerDown={event => drag(event, row.id)}><GripVertical size={16}/></span>
          <label><input type="checkbox" checked={row.on} disabled={fixed} aria-describedby={fixed ? `${id}-fixed` : undefined}
            onChange={event => setOrder(order.map(item => item.id === row.id ? { ...item, on: event.target.checked } : item))}/>{label}</label>
          <button type="button" aria-label={`Move ${label} up`} aria-disabled={i === 0} onClick={() => move(row.id, i - 1)}>Up</button>
          <button type="button" aria-label={`Move ${label} down`} aria-disabled={i === order.length - 1} onClick={() => move(row.id, i + 1)}>Down</button>
        </li>;
      })}</ol>
      <p id={`${id}-fixed`}>{NAME_PARTS[FIXED_PART]} always stays, for example Channel-Match, so two files never get the same name. Parts that don’t apply to a file are left out.</p>
      <form className="export-names-save" onSubmit={event => { event.preventDefault(); savePreset(); }}>
        <label className="export-names-field">Save as a preset<input ref={nameField} value={newName} maxLength={MAX_PRESET_NAME} placeholder="Preset name" onChange={event => setNewName(event.target.value)}/></label>
        <button type="submit">Save preset</button>
        {index >= 0 && <button type="button" onClick={deletePreset}>Delete {presets[index].name}</button>}
      </form>
      <p role="status">{message}</p>
    </div>
  </details>;
}
