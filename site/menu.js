// The menu of the product site (all pages, every screen size). The bar shows the name, the
// language switch and a hamburger button; the button opens a full-screen sheet: the bar's links
// in large type, and the footer's other links (Impressum, privacy, GitHub) small at the bottom.
// It opens and closes with an ease-in-out curtain; the copies keep their data-t, so the language
// switch translates them with the rest of the page.
(() => {
  const bar = document.querySelector(".bar");
  const button = bar?.querySelector(".menu-btn");
  const nav = bar?.querySelector("nav");
  if (!bar || !button || !nav) return;

  const sheet = document.createElement("nav");
  sheet.className = "menu-sheet";
  sheet.id = "site-menu";
  sheet.setAttribute("aria-label", nav.getAttribute("aria-label") || "Menü");
  sheet.inert = true;

  const main = document.createElement("div");
  main.className = "menu-main";
  const shown = new Set();
  nav.querySelectorAll("a").forEach((link, i) => {
    const copy = link.cloneNode(true);
    copy.style.setProperty("--i", String(i));
    main.append(copy);
    shown.add(link.getAttribute("href"));
  });
  const more = document.createElement("div");
  more.className = "menu-more";
  more.style.setProperty("--i", String(main.children.length));
  document.querySelectorAll("footer .links a").forEach((link) => {
    if (!shown.has(link.getAttribute("href"))) more.append(link.cloneNode(true));
  });
  sheet.append(main, more);
  // Right after the bar, so the keyboard goes from the button straight into the menu.
  bar.after(sheet);
  button.setAttribute("aria-controls", sheet.id);

  const LABEL = {
    de: ["Menü öffnen", "Menü schließen"],
    en: ["Open menu", "Close menu"],
    he: ["פתיחת התפריט", "סגירת התפריט"],
  };
  const isOpen = () => sheet.classList.contains("open");
  const label = () => {
    const words = LABEL[document.documentElement.lang] || LABEL.de;
    button.setAttribute("aria-label", words[isOpen() ? 1 : 0]);
  };
  const set = (open) => {
    sheet.classList.toggle("open", open);
    bar.classList.toggle("open", open);
    document.documentElement.classList.toggle("menu-open", open);
    sheet.inert = !open;
    button.setAttribute("aria-expanded", String(open));
    label();
  };

  button.addEventListener("click", () => set(!isOpen()));
  // Closed before the link is followed, so a jump within the page can scroll again.
  sheet.addEventListener("click", (event) => {
    if (event.target.closest("a")) set(false);
  });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen()) {
      set(false);
      button.focus();
    }
  });
  // The language switch changes <html lang>; the button's spoken name follows it.
  new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  label();
})();
