// Apply a saved light or black-and-white theme before the first paint. Dark is the default; see site/lib/display-preferences.ts.
try {
  const theme = JSON.parse(localStorage.getItem("yinyang-display-preferences") || "{}").siteTheme;
  if (theme === "light" || theme === "mono") document.documentElement.dataset.siteTheme = theme;
} catch {}
