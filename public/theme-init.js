// Sets the theme before the first paint: the one chosen in Settings, or the browser's own light or dark setting.
// site/lib/display-preferences.ts keeps it up to date afterwards.
(() => {
  let theme;
  try { theme = JSON.parse(localStorage.getItem("yinyang-display-preferences") || "{}").siteTheme; } catch {}
  if (theme !== "dark" && theme !== "light" && theme !== "mono") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  if (theme !== "dark") document.documentElement.dataset.siteTheme = theme;
})();
