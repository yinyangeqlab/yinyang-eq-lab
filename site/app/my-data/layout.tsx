import { env } from "cloudflare:workers";
import { invitesEnabled } from "@/lib/invite-settings.mjs";
import { InviteModeProvider } from "@/components/invite-mode";
import type { Metadata } from "next";
import { shareMetadata } from "@/lib/share-metadata";
export const metadata: Metadata = shareMetadata("/my-data");
// Only My Data needs the current invitation wording. Admission is enforced separately at the edge.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const enabled = env.DB ? await invitesEnabled(env.DB).catch(() => null) : null;
  return <InviteModeProvider enabled={enabled}>{children}</InviteModeProvider>;
}
