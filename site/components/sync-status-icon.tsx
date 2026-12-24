"use client";
import { Check, CircleAlert, RefreshCw } from "lucide-react";
import { createPortal } from "react-dom";

const states = {
  working: { Icon: RefreshCw, label: "Syncing" },
  matched: { Icon: Check, label: "Up to date" },
  attention: { Icon: CircleAlert, label: "Needs a look" },
};
export type SyncIconState = keyof typeof states;

/** Account sync at a glance, inside the Sync & Devices link of the Settings menu. */
export default function SyncStatusIcon({ slot, state, message }: { slot: HTMLElement | null; state: SyncIconState; message: string }) {
  if (!slot) return null;
  const { Icon, label } = states[state];
  return createPortal(<span className="yy-sync" data-state={state} title={message}><Icon aria-hidden="true"/>{label}</span>, slot);
}
