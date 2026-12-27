import { useCallback, useEffect, useRef } from "react";

/**
 * A button that is disabled or removed during a request drops the keyboard focus to the page. Call the returned function
 * before the request. When `busy` ends, the focus goes back to the button, or to `other` if the button is gone.
 */
export function useReturnFocus(busy: boolean) {
  const held = useRef<{ from: Element; other?: () => HTMLElement | null | undefined } | null>(null);
  useEffect(() => {
    if (busy || !held.current) return;
    const { from, other } = held.current;
    held.current = null;
    // The listener has moved on.
    if (document.activeElement && document.activeElement !== document.body && document.activeElement !== from) return;
    const usable = from instanceof HTMLElement && from.isConnected && !from.matches(":disabled");
    (usable ? from : other?.())?.focus();
  }, [busy]);
  return useCallback((other?: () => HTMLElement | null | undefined) => {
    const from = document.activeElement;
    held.current = from && from !== document.body ? { from, other } : null;
  }, []);
}
