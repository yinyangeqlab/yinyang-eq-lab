/** Whether this device draws WebGL on its graphics chip. Asked once, away from the page's own thread, and at most four seconds long. */
let answer: Promise<boolean> | undefined;
export const canDrawGraphics = () => answer ??= new Promise<boolean>(resolve => {
  if (typeof WebGL2RenderingContext === "undefined") { resolve(false); return; }
  if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") { resolve(true); return; }
  let worker: Worker | undefined;
  const timeout = window.setTimeout(() => finish(false), 4000);
  function finish(allowed: boolean) { window.clearTimeout(timeout); worker?.terminate(); resolve(allowed); }
  try {
    worker = new Worker(new URL("./graphics-check.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = event => finish(event.data === true);
    worker.onerror = () => finish(true);
  } catch { finish(true); }
});
