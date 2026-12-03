// Apply a saved light theme before the first paint. Dark is the default; see site/lib/display-preferences.ts.
try {
  if (JSON.parse(localStorage.getItem("yinyang-display-preferences") || "{}").siteTheme === "light") document.documentElement.dataset.siteTheme = "light";
} catch {}
