// Asks for the homepage's first picture at once: its address stands in a style file, which a slow phone reads a second later.
// The theme is chosen as in public/theme-init.js, which has to wait for the styles. Black and white keeps its later request.
(() => {
  const pictures = document.currentScript.dataset;
  let theme;
  try { theme = JSON.parse(localStorage.getItem("yinyang-display-preferences") || "{}").siteTheme; } catch {}
  if (theme === "mono") return;
  if (theme !== "dark" && theme !== "light") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  const link = document.createElement("link");
  link.rel = "preload"; link.as = "image"; link.fetchPriority = "high";
  link.href = pictures[matchMedia("(width < 37.5em)").matches ? `${theme}Phone` : theme];
  document.head.append(link);
})();
