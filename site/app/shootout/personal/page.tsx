import { redirect } from "next/navigation";

type Query = Promise<Record<string, string | string[] | undefined>>;

// The Personal test moved to the Listen screen. Its old view (personal-view.tsx) is kept until Phase 4.
export default async function PersonalPage({ searchParams }: { searchParams: Query }) {
  const example = (await searchParams).example;
  redirect(`/listen?mode=personal${example === "results" ? "&example=results" : ""}`);
}
