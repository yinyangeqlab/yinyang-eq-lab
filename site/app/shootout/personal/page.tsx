import { redirect } from "next/navigation";

type Query = Promise<Record<string, string | string[] | undefined>>;

// The Personal test is on the Listen screen. Older links still come here.
export default async function PersonalPage({ searchParams }: { searchParams: Query }) {
  const example = (await searchParams).example;
  redirect(`/listen?mode=personal${example === "results" ? "&example=results" : ""}`);
}
