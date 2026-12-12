import { Suspense } from "react";
import ListenScreen, { ListenLoading } from "@/components/listen/listen-screen";
import { listenModeFor } from "@/lib/site-nav";

type Query = Promise<Record<string, string | string[] | undefined>>;

// The fallback is the Listen frame for the requested mode with a loading status, so the first response already
// has the stage in place and the footer below it, before the client checks the session.
export default async function ListenPage({ searchParams }: { searchParams: Query }) {
  const value = (await searchParams).mode;
  const mode = listenModeFor(Array.isArray(value) ? value[0] : value);
  return <Suspense fallback={<ListenLoading mode={mode}/>}><ListenScreen/></Suspense>;
}
