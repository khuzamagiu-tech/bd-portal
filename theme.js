// Light / dark theme switch. The choice is remembered in this browser.
(() => {
  const root = document.documentElement;
  const saved = () => { try { return localStorage.getItem("theme"); } catch (e) { return null; } };
  root.dataset.theme = saved() === "dark" ? "dark" : "light";

  document.addEventListener("DOMContentLoaded", () => {
    const buttons = [];
    const label = () => {
      const dark = root.dataset.theme === "dark";
      buttons.forEach((b) => {
        b.textContent = dark ? "\u2600 Light" : "\u263E Dark";
        b.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      });
    };
    const make = () => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "themeBtn";
      b.addEventListener("click", () => {
        const next = root.dataset.theme === "dark" ? "light" : "dark";
        root.dataset.theme = next;
        try { localStorage.setItem("theme", next); } catch (e) {}
        label();
      });
      buttons.push(b);
      return b;
    };
    const logout = document.getElementById("logout");
    if (logout) logout.before(make());
    const floating = make();
    floating.id = "themeFloat";
    document.body.append(floating);
    label();
  });
})();
