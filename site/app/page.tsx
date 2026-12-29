import FirstListenHome from "./home-content";
import mountain from "@/components/ink/mountain-ink.webp?url&no-inline";
import mountainPhone from "@/components/ink/mountain-ink-phone.webp?url&no-inline";
import wave from "@/components/ink/wave-ink.webp?url&no-inline";
import wavePhone from "@/components/ink/wave-ink-phone.webp?url&no-inline";
import { shareMetadata } from "@/lib/share-metadata";
import { SITE_NAME, SITE_ORIGIN } from "@/lib/share-pages.mjs";

export const metadata = shareMetadata("/");

const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: `${SITE_ORIGIN}/`,
};

// The print's two largest pictures are asked for with the page. Masks are fetched like fonts, so the early request says the same.
const early = [[mountain, "(width >= 45em)"], [wave, "(width >= 45em)"], [mountainPhone, "(width < 45em)"], [wavePhone, "(width < 45em)"]];

export default function HomePage() {
  return <>
    {early.map(([href, media]) => <link key={href} rel="preload" as="image" type="image/webp" href={href} media={media} crossOrigin="anonymous" />)}
    <script type="application/ld+json" dangerouslySetInnerHTML={{
      __html: JSON.stringify(website).replace(/</g, "\\u003c"),
    }} />
    <FirstListenHome />
  </>;
}
