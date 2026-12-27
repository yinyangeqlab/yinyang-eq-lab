import FirstListenHome from "./home-content";
import earlyPicture from "./early-picture.js?url&no-inline";
import day from "@/components/first-listen/day-scene.webp?url&no-inline";
import dayPhone from "@/components/first-listen/day-scene-phone.webp?url&no-inline";
import night from "@/components/first-listen/night-scene.webp?url&no-inline";
import nightPhone from "@/components/first-listen/night-scene-phone.webp?url&no-inline";
import { shareMetadata } from "@/lib/share-metadata";
import { SITE_NAME, SITE_ORIGIN } from "@/lib/share-pages.mjs";

export const metadata = shareMetadata("/");

const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: `${SITE_ORIGIN}/`,
};

export default function HomePage() {
  return <>
    <script async src={earlyPicture} fetchPriority="high" data-dark={night} data-dark-phone={nightPhone} data-light={day} data-light-phone={dayPhone} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{
      __html: JSON.stringify(website).replace(/</g, "\\u003c"),
    }} />
    <FirstListenHome />
  </>;
}
