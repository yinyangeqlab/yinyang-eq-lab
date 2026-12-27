"use client";
import { useEffect, useRef, useState } from "react";
import { curveSideNote } from "@/lib/curves";
import { fileText } from "@/lib/file-text";

export default function MeasurementFileDrop({ name, label, disabled, secondary = false, onPicked }: { name: string; label: string; disabled: boolean; secondary?: boolean; onPicked: () => void }) {
  const input = useRef<HTMLInputElement>(null), newest = useRef<File>(undefined);
  const [filename, setFilename] = useState("");
  /** What a listener should know about the chosen file, such as a second column that is not used. */
  const [note, setNote] = useState<string>();
  const [dragging, setDragging] = useState(false);
  async function show(file?: File) {
    newest.current = file; setFilename(file?.name ?? ""); setNote(undefined);
    if (!file || file.size > 4_000_000) return;
    // A file that cannot be read is explained when the measurement is saved.
    const text = await fileText(file).catch(() => "");
    if (newest.current === file) setNote(curveSideNote(text));
  }
  // The form clears itself after saving a new measurement.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const reset = () => void show();
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, []);
  return <label className={`file-label measurement-drop${secondary ? " measurement-drop-secondary" : ""}${disabled ? " is-disabled" : ""}${dragging ? " is-dragging" : ""}`}
    onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }} onDragLeave={() => setDragging(false)}
    onDrop={event => {
      event.preventDefault(); setDragging(false);
      if (disabled || !input.current || !event.dataTransfer.files.length) return;
      if (event.dataTransfer.files.length > 1) { setNote("Drop one file here. Left and Right each have their own box."); return; }
      input.current.files = event.dataTransfer.files;
      void show(event.dataTransfer.files[0]); onPicked();
    }}>
    {label}<input ref={input} name={name} type="file" disabled={disabled} accept=".csv,.txt,text/csv,text/plain" onChange={event => { void show(event.target.files?.[0]); onPicked(); }}/>
    <span className="drop-zone"><strong>{filename || "Drop CSV / TXT here or choose file"}</strong><small aria-live="polite" data-note={note && ""}>{note ?? "Frequency (Hz), level (dB) · up to 4 MB"}</small></span>
  </label>;
}
