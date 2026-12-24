"use client";

import { useRef } from "react";
import { Button } from "@/components/kit";
import { setupNames, type SharedSetup } from "@/lib/shared-setup";
import "./setup-offer.css";

/** Headphones or a target chosen in another tool, offered where taking them at once would replace work the listener has started. */
export default function SetupOffer({ setup, onUse, onDismiss }: { setup: SharedSetup; onUse: () => void; onDismiss: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  /** The buttons go away with the answer, so keyboard focus moves to the part of the page they were in. */
  function answer(act: () => void) {
    const place = root.current?.parentElement;
    if (place && !place.hasAttribute("tabindex")) place.tabIndex = -1;
    place?.focus({ preventScroll: true });
    act();
  }
  return <div className="setup-offer" ref={root}>
    <p role="status">You chose <strong>{setupNames(setup)}</strong> in {setup.from}.</p>
    <div><Button onClick={() => answer(onUse)}>Use here</Button><Button weight="quiet" onClick={() => answer(onDismiss)}>Keep mine</Button></div>
  </div>;
}
