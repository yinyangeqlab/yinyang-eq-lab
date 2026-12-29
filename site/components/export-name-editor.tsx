"use client";

import { useState, useSyncExternalStore } from "react";
import { DEFAULT_NAMES, readNameSettings, watchNameSettings, type NameSettings } from "@/lib/export-name-settings";
import LoadPart from "@/components/load-part";
import "./export-name-editor.css";

const loadChoices = () => import("./export-name-choices");

/** Chooses which parts every downloaded file name holds, and in which order. `names` gives this page's next file names for the preview. */
export default function ExportNameEditor({ names }: { names: (settings: NameSettings) => string[] }) {
  const settings = useSyncExternalStore(watchNameSettings, readNameSettings, () => DEFAULT_NAMES);
  const [opened, setOpened] = useState(false);
  return <details className="export-names" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary>File name <span>{names(settings)[0]}</span></summary>
    {opened && <LoadPart name="The file name choices" load={loadChoices} loading={<p role="status">Loading the choices…</p>} props={{ names }}/>}
  </details>;
}
