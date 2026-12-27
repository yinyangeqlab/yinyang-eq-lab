// Sets the theme before the first paint: the one chosen in Settings, or the browser's own light or dark setting.
// Pause Motion is set here too, before any animation starts. site/lib/display-preferences.ts keeps both up to date afterwards.
(() => {
  const KEY = "yinyang-display-preferences", root = document.documentElement;
  // The bar of a phone browser. The same colors are in display-preferences.ts.
  const barColors = {
    dark: "#090b10",
    light: "#f3f5f8",
    mono: "#000000",
    "mono-white": "#ffffff",
  };
  let bar;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } };
  const mark = (name, value) => { if (value) root.dataset[name] = value; else delete root.dataset[name]; };
  const show = () => {
    let { siteTheme: theme, monoGround: ground, motion } = read();
    if (theme !== "dark" && theme !== "light" && theme !== "mono") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    const white = theme === "mono" && ground === "white";
    mark("siteTheme", theme !== "dark" && theme);
    mark("monoGround", white && ground);
    mark("motion", motion === "reduced" && motion);
    if (!document.head) return;
    if (!bar) document.head.append(bar = Object.assign(document.createElement("meta"), { name: "theme-color" }));
    bar.content = barColors[white ? "mono-white" : theme];
  };
  show();
  // Settings opens before the page's scripts run. It shows what is saved, and a choice made that early is kept here.
  document.addEventListener?.("toggle", ({ target: menu }) => {
    if (!menu.open || !menu.matches?.("[data-early-settings]")) return;
    const { siteTheme, motion } = read(), option = value => menu.querySelector(`[name="site-theme"][value="${value}"]`);
    (["dark", "light", "mono"].includes(siteTheme) && option(siteTheme) || option("system")).checked = true;
    menu.querySelector('[name="pause-motion"]').checked = motion === "reduced";
  }, true);
  document.addEventListener?.("change", event => {
    const { name, value, checked } = event.target;
    if (!event.target.closest?.("[data-early-settings]")) return;
    const choice = name === "site-theme" ? { siteTheme: value } : name === "pause-motion" ? { motion: checked ? "reduced" : "auto" } : {};
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...choice })); } catch { return; }
    show();
  }, true);
  // A press on Play before the page's scripts run is noted here. The player carries it out when it starts.
  document.addEventListener?.("click", event => {
    if (event.target.closest?.("#sample[data-locked] #transport, [data-early]")) root.dataset.earlyPlay = "";
  }, true);
})();
