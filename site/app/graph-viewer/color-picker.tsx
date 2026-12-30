"use client";
// A small popup for one curve's color: presets to step through, a wheel with brightness, and a hex value. Mono has no colors to choose, so the page leaves it out there.
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { Button } from "@/components/kit";
import { colorName, contrast, drawnColor, GRAPH_COLORS, hexFor, hexToHsv, hsvToHex, parseHex, type CurveColor, type Hsv } from "@/lib/graph-color";
import { useSiteTheme } from "@/lib/graph-theme";

const PAPER = { dark: "#13151a", light: "#f3f5f8" };
const hold = (value: number) => Math.min(1, Math.max(0, value));

export default function ColorPicker({ name, color, onChange, onClose }: { name: string; color: CurveColor; onChange: (color: CurveColor) => void; /** `refocus` when the popup was closed from inside it. */ onClose: (refocus: boolean) => void }) {
  const theme = useSiteTheme() === "light" ? "light" : "dark", hex = hexFor(color, theme === "light");
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose), note = useId();
  // The wheel keeps its own position: black and grey have no hue, so it cannot be read back from the hex value.
  const [spot, setSpot] = useState<Hsv & { hex: string }>(() => ({ ...hexToHsv(hex), hex }));
  const wheel = spot.hex === hex ? spot : { ...hexToHsv(hex), hex };
  const [draft, setDraft] = useState<string | null>(null), [finished, setFinished] = useState(false);
  const wrong = draft !== null && (!/^\s*#?[0-9a-f]{0,6}\s*$/i.test(draft) || finished && !parseHex(draft));

  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const node = box.current;
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: "nearest" });
    const outside = (event: Event) => { if (node && !node.contains(event.target as Node) && !(event.target as Element).closest?.("[data-color-button]")) close.current(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);

  function choose(next: CurveColor) { setDraft(null); setFinished(false); onChange(next); }
  function move(next: Partial<Hsv>) {
    const hsv = { hue: ((next.hue ?? wheel.hue) % 360 + 360) % 360, saturation: hold(next.saturation ?? wheel.saturation), value: hold(next.value ?? wheel.value) }, picked = hsvToHex(hsv);
    setSpot({ ...hsv, hex: picked });
    choose(picked);
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    const area = event.currentTarget.getBoundingClientRect(), x = event.clientX - area.left - area.width / 2, y = event.clientY - area.top - area.height / 2;
    // A very dark color would hide what the wheel is doing, so picking on it starts from a visible brightness.
    move({ hue: Math.atan2(x, -y) * 180 / Math.PI, saturation: Math.hypot(x, y) / (area.width / 2), value: Math.max(.35, wheel.value) });
  }
  function finishHex() {
    if (draft === null) return;
    const next = parseHex(draft);
    if (next) choose(next); else if (draft.trim() === "") choose(color); else setFinished(true);
  }
  const angle = wheel.hue * Math.PI / 180;
  return <div className="graph-colors" ref={box} role="dialog" aria-label={`Color of ${name}`} tabIndex={-1} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(true); } }}
    onBlur={({ currentTarget, relatedTarget: next }) => { if (next && !currentTarget.contains(next) && !next.closest("[data-color-button][aria-expanded=true]")) onClose(false); }}>
    <div className="graph-presets" role="group" aria-label="Preset colors">{GRAPH_COLORS.map((row, index) => <button key={row.name} type="button" aria-label={row.name} title={row.name} aria-pressed={color === index} style={{ background: drawnColor(index) }} onClick={() => choose(index)}/>)}</div>
    <div className="graph-wheel-row">
      <div className="graph-wheel" role="slider" tabIndex={0} aria-label="Color wheel" aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(wheel.hue) % 360} aria-valuetext={`Hue ${Math.round(wheel.hue)} degrees, strength ${Math.round(wheel.saturation * 100)} percent`}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); point(event); }} onPointerMove={event => { if (event.buttons) point(event); }}
        onKeyDown={event => {
          const step = { ArrowRight: { hue: wheel.hue + 5 }, ArrowLeft: { hue: wheel.hue - 5 }, ArrowUp: { saturation: wheel.saturation + .05 }, ArrowDown: { saturation: wheel.saturation - .05 } }[event.key];
          if (step) { event.preventDefault(); move(step); }
        }}><span style={{ left: `${50 + 50 * wheel.saturation * Math.sin(angle)}%`, top: `${50 - 50 * wheel.saturation * Math.cos(angle)}%`, background: hex }}/></div>
      <div className="graph-color-fields">
        <label>Brightness<input type="range" min={0} max={100} value={Math.round(wheel.value * 100)} onChange={event => move({ value: Number(event.target.value) / 100 })}/></label>
        <label>Hex<input type="text" spellCheck={false} autoComplete="off" autoCapitalize="off" maxLength={20} value={draft ?? hex.toUpperCase()} aria-invalid={wrong || undefined} aria-describedby={wrong ? note : undefined}
          onChange={event => { const next = event.target.value; setFinished(false); if (/^\s*#?[0-9a-f]{6}\s*$/i.test(next)) choose(parseHex(next)!); else setDraft(next); }}
          onBlur={finishHex} onKeyDown={event => { if (event.key === "Enter") finishHex(); }}/></label>
      </div>
    </div>
    {wrong && <p id={note} className="graph-error" role="alert">Use 3 or 6 digits, 0 to 9 and A to F, such as #5ED3BD. Still {hex.toUpperCase()}.</p>}
    {!wrong && contrast(hex, PAPER[theme]) < 2 && <p className="graph-note" role="status">This color is hard to see on the current background.</p>}
    <div className="graph-color-actions"><Button onClick={() => choose(typeof color === "number" ? (color + 1) % GRAPH_COLORS.length : 0)}>Next color</Button><span>{typeof color === "number" ? colorName(color) : "Custom"}</span><Button weight="quiet" onClick={() => onClose(true)}>Done</Button></div>
  </div>;
}
