/** What the two error pages (error.tsx and global-error.tsx) share. */

type PageError = Error & { digest?: string };

// The error page is drawn anew after a reset that did not help, so this is kept outside it.
let resetBefore = false;

/** Draws the page once more, or loads it again where drawing cannot help: after a failure on the server, after a reset
 * that led back here, and after a script file that did not arrive, which stays missing until the page is loaded again. */
export function tryAgain(error: PageError, reset?: () => void) {
  const missingFile = /dynamically imported module|module script/i.test(error.message);
  // Without a connection, loading again would only show the browser's own page.
  if (!reset || navigator.onLine && (error.digest || missingFile || resetBefore)) { window.location.reload(); return; }
  resetBefore = true;
  reset();
}

/** Moves the focus to the heading, so it is read first. A shootout inside another site leaves the focus where it is. */
export function focusFailure(heading: HTMLElement | null) {
  if (window.parent === window || document.hasFocus()) heading?.focus();
}
