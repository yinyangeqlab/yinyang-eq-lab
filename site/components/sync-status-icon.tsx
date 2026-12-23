"use client";
import { Check, CircleAlert, RefreshCw } from "lucide-react";
import { createPortal } from "react-dom";

const icons = { working: RefreshCw, matched: Check, attention: CircleAlert };
export type SyncIconState = keyof typeof icons;

/** Account sync at a glance, placed beside Settings in the top bar. It opens Sync & Devices. */
export default function SyncStatusIcon({ slot, state, message }: { slot: HTMLElement | null; state: SyncIconState; message: string }) {
  if (!slot) return null;
  const Icon = icons[state];
  return createPortal(<a className="yy-sync" data-state={state} href="/account-sync" aria-label={`Sync: ${message}`} title={`Sync: ${message}`}><Icon aria-hidden="true"/></a>, slot);
}
