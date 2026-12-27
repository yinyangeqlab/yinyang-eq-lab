"use client";
import { useEffect, useRef, useState } from "react";
import { useDisplayPreferences } from "@/lib/use-display-preferences";
import { focusFailure, tryAgain } from "./failed-page";

// Nothing of the site is left when the frame itself fails, its styles included, so this page has its own few colors.
const styles = `
html { color-scheme: dark; --ground: #090b10; --words: #f1f3f7; --second: #a8afbd; --edge: #5b6270; --fill: #d9dee8; --on-fill: #12161e; }
html[data-site-theme="light"] { color-scheme: light; --ground: #f3f5f8; --words: #131722; --second: #4a5262; --edge: #7f899b; --fill: #3e4859; --on-fill: #fff; }
html[data-site-theme="mono"] { --ground: #000; --words: #fff; --second: #e0e0e0; --edge: #fff; --fill: #fff; --on-fill: #000; }
html[data-site-theme="mono"][data-mono-ground="white"] { color-scheme: light; --ground: #fff; --words: #000; --second: #262626; --edge: #000; --fill: #000; --on-fill: #fff; }
body { margin: 0; background: var(--ground); color: var(--words); }
.failed { box-sizing: border-box; max-width: 40rem; margin: 0 auto; padding: 20vh 1rem 3rem; font: 400 1rem/1.5 "YinYang UI", "Barlow", system-ui, sans-serif; }
.failed h1 { margin: 0 0 .75rem; font: inherit; font-weight: 700; font-size: 2rem; line-height: 1.15; outline: none; }
.failed p { margin: 0 0 1.5rem; color: var(--second); }
.failed-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
.failed :is(button, a) { box-sizing: border-box; min-height: 44px; padding: 0 1rem; display: inline-flex; align-items: center; border: 1px solid var(--edge); border-radius: 10px; background: none; color: var(--words); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
.failed button:first-child { border-color: var(--fill); background: var(--fill); color: var(--on-fill); }
.failed :is(button, a):focus-visible { outline: 2px solid var(--fill); outline-offset: 2px; }
`;

/** Shown when the frame around every page failed. */
export default function SiteFailed({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A new <html> starts without the marks of the theme, so the first drawing takes them over from the old one.
  const [marks] = useState(() => {
    const { siteTheme, monoGround } = typeof document === "undefined" ? {} as DOMStringMap : document.documentElement.dataset;
    return { "data-site-theme": siteTheme, "data-mono-ground": monoGround };
  });
  const [embedded] = useState(() => typeof window !== "undefined" && window.location.pathname.startsWith("/embed/"));
  useDisplayPreferences();
  useEffect(() => { focusFailure(heading.current); }, []);
  return <html lang="en" {...marks} suppressHydrationWarning>
    <head>
      <title>YinYang EQ</title>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      {/* eslint-disable-next-line @next/next/no-sync-scripts -- deferring it would show the dark theme first. */}
      <script src="/theme-init.js" />
      <style dangerouslySetInnerHTML={{ __html: styles }} />
    </head>
    <body>
      <main className="failed">
        <div role="alert">
          <h1 ref={heading} tabIndex={-1}>YinYang EQ Stopped Working</h1>
          <p>Something went wrong while showing this page. Try again first. If that does not help, reload the page.</p>
        </div>
        <div className="failed-actions">
          <button type="button" onClick={() => tryAgain(error, reset)}>Try again</button>
          <button type="button" onClick={() => window.location.reload()}>Reload</button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- A fresh document leaves the failed page behind. */}
          {!embedded && <a href="/">Home</a>}
        </div>
      </main>
    </body>
  </html>;
}
