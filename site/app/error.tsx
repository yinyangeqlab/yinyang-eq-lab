"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { focusFailure, tryAgain } from "./failed-page";

// Plain buttons with the look of the kit, which the frame has already loaded: a style file that this page loads itself
// would come before the styles of the site on every page, and turn their order around.
/** Shown in place of a page that failed. The header, tabs and footer around it stay. */
export default function PageFailed({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const embedded = usePathname()?.startsWith("/embed/");
  useEffect(() => { focusFailure(heading.current); }, []);
  return <main className="yy-failed">
    <div role="alert">
      <h1 ref={heading} tabIndex={-1}>This Page Stopped Working</h1>
      <p>Something went wrong while showing it. Try again first. If that does not help, reload the page.</p>
    </div>
    <div className="yy-failed-actions">
      <button type="button" className="yy-button" data-weight="primary" onClick={() => tryAgain(error, reset)}>Try again</button>
      <button type="button" className="yy-button" onClick={() => window.location.reload()}>Reload</button>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- A fresh document leaves the failed page behind. */}
      {!embedded && <a className="yy-button" href="/">Home</a>}
    </div>
  </main>;
}
