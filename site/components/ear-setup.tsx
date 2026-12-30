"use client";
import { useState } from "react";
import { Headphones } from "lucide-react";
import LoadPart from "@/components/load-part";
import { earSetupCode, earSetupLabel } from "@/lib/ear-setup";
import { useEarSetup } from "@/lib/use-ear-setup";
import "./ear-setup.css";

const loadFields = () => import("./ear-setup-fields");

/** One button for the players. It says what is on, so a changed setting is never out of sight. */
export default function EarSetup() {
  const setup = useEarSetup(), changed = setup.swap || setup.polarity !== "original", [opened, setOpened] = useState(false);
  return <details className="headphone-sides" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary><Headphones aria-hidden="true"/>Headphone Sides{changed && <small>{earSetupLabel(earSetupCode(setup))}</small>}</summary>
    {opened && <LoadPart name="Headphone Sides" load={loadFields} loading={<p role="status">Loading…</p>} props={{}}/>}
  </details>;
}
