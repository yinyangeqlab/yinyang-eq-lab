import type { Metadata } from "next";
import EmbedShootout from "@/components/embed-shootout";
import { getShootout } from "@/lib/embed-store";
import { requestShareImage } from "@/lib/share-metadata";
import { previewTitle, sharedShootoutCard } from "@/lib/share-pages.mjs";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // Chat apps keep a preview. After a failed read it is the general one, which stays true.
  const shootout = await getShootout(id).catch(() => undefined);
  if (shootout === null) {
    const title = "Shootout Not Found";
    return {
      title: `${title} | YinYang EQ`,
      robots: { index: false, follow: false },
      openGraph: { title, images: [] },
      twitter: { card: "summary", title, images: [] },
    };
  }
  const title = shootout?.title ?? previewTitle(sharedShootoutCard);
  const description = !shootout ? sharedShootoutCard.description : `A blind A/B shootout of ${shootout.targetIds.length} headphone targets. Put on headphones, pick the one that sounds better, then see which was which. No account needed. Completed runs include your choices, optional setup and whether curves were shown.`;
  const { image, twitterImage } = await requestShareImage(sharedShootoutCard);
  return {
    title: `${title} | YinYang EQ`,
    description,
    alternates: { canonical: `/s/${id}` },
    robots: { index: false, follow: false },
    openGraph: { type: "website", siteName: "YinYang EQ", title, description, url: `/s/${id}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: twitterImage },
  };
}

export default async function ShootoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EmbedShootout id={id} />;
}
