// A software WebGL context can take over a second just to initialize.
// Probe away from the UI thread and return only the rendering decision.
function canDraw() {
  if (typeof OffscreenCanvas === "undefined") return true;
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2", {
    failIfMajorPerformanceCaveat: true, powerPreference: "low-power", antialias: false,
  });
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const software = info && /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return !software;
}
self.postMessage(canDraw());
export {};
