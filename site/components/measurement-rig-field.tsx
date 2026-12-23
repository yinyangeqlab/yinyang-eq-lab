"use client";
import { useId, useState } from "react";

type DeviceType = "ie" | "oe";

/** Rig names offered in the measurement form. These are labels only: nothing converts between rigs.
 * EarEqual BCR measures headphones, so it is offered for Over-Ear only. Any other rig can still be typed. */
export function rigSuggestions(type: DeviceType): readonly string[] {
  return type === "oe" ? ["711", "KEMAR", "5128", "EarEqual BCR"] : ["711", "KEMAR", "5128"];
}

export default function MeasurementRigField({ type, rig }: { type?: DeviceType; rig?: string }) {
  const [deviceType, setDeviceType] = useState<DeviceType>(type ?? "ie"), listId = useId();
  const suggestions = rigSuggestions(deviceType);
  return <>
    <label>Device type<select name="type" defaultValue={type ?? "ie"} onChange={event => setDeviceType(event.currentTarget.value === "oe" ? "oe" : "ie")}><option value="ie">In-Ear</option><option value="oe">Over-Ear</option></select></label>
    <label>Measurement test equipment (rig)<small>Find this in the file creator’s notes; do not guess. Examples: {suggestions.join(", ")}.</small><input name="rig" required maxLength={120} defaultValue={rig} list={listId} placeholder="711, KEMAR, 5128, other…" /></label>
    <datalist id={listId}>{suggestions.map(name => <option key={name} value={name} />)}</datalist>
  </>;
}
