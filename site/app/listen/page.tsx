import { redirect } from "next/navigation";
import { Suspense } from "react";
import ListenChooser from "@/components/listen/listen-chooser";
import ListenScreen, { ListenLoading } from "@/components/listen/listen-screen";
import { listenHref, listenModeFor } from "@/lib/site-nav";
import { shareMetadata } from "@/lib/share-metadata";

type Query = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: Query }) {
  const raw = (await searchParams).mode;
  const mode = Array.isArray(raw) ? raw[0] : raw;
  return shareMetadata("/listen", typeof mode === "string" ? new URLSearchParams({ mode }).toString() : "");
}

// The fallback is the Listen frame for the requested mode with a loading status, so the first response already
// has the stage in place and the footer below it, before the client checks the session.
export default async function ListenPage({ searchParams }: { searchParams: Query }) {
  const value = (await searchParams).mode;
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "compare") redirect(listenHref("compare"));
  // No test named: show what the four are for. Every link to a test names it.
  if (!raw) return <ListenChooser/>;
  const mode = listenModeFor(raw);
  return <Suspense fallback={<ListenLoading mode={mode}/>}><ListenScreen/></Suspense>;
}
