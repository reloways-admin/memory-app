// The language switch of the product site's smaller pages (ready.html, datenschutz.html), the same
// as on the home page: German is written in the page, English and Hebrew come from window.PAGE_T
// (the page's own words) and SHARED (the bar and the footer). The choice is kept in this browser
// under the same key as on the home page, so it follows the reader from page to page.

const REPO = "https://github.com/reloways-admin/memory-app";
// The live demo, opened in the reader's language (its door keeps it, app/api/demo/lang).
const DEMO = "https://memory-app-demo-eight.vercel.app";
document.querySelectorAll("[data-repo]").forEach((a) => (a.href = REPO));

const SHARED = {
  en: {
    "name": "Memories",
    "nav.home": "The app", "nav.demo": "Live demo", "nav.how": "How it works", "nav.start": "Set up", "nav.ready": "Ready for you",
    "foot.a": "Open source under the MIT license.",
    "foot.impressum": "Legal notice", "foot.privacy": "Privacy", "foot.ready": "Ready for you",
    "foot.love": 'Designed and developed with love <span role="img" aria-label="♥">❤️</span> by <a href="https://redigma.com" target="_blank" rel="noopener noreferrer" dir="ltr" class="brand">Redigma</a>',
  },
  he: {
    "name": "זיכרונות",
    "nav.home": "האפליקציה", "nav.demo": "דמו חי", "nav.how": "איך זה עובד", "nav.start": "להקים", "nav.ready": "מוכן בשבילכם",
    "foot.a": "קוד פתוח ברישיון MIT.",
    "foot.impressum": "פרטי ספק השירות", "foot.privacy": "פרטיות", "foot.ready": "מוכן בשבילכם",
    "foot.love": 'עוצב ופותח באהבה <span role="img" aria-label="♥">❤️</span> על ידי <a href="https://redigma.com" target="_blank" rel="noopener noreferrer" dir="ltr" class="brand">Redigma</a>',
  },
};

const PAGE = window.PAGE_T || {};
const T = {
  de: {},
  en: { ...SHARED.en, ...(PAGE.en || {}) },
  he: { ...SHARED.he, ...(PAGE.he || {}) },
};
document.querySelectorAll("[data-t]").forEach((el) => (T.de[el.dataset.t] = el.hasAttribute("data-html") ? el.innerHTML : el.textContent));
document.querySelectorAll("[data-t-placeholder]").forEach((el) => (T.de[el.dataset.tPlaceholder] = el.getAttribute("placeholder") || ""));
T.de.title = document.title;

let lang = "de";
/** The words of the page in the reader's language, for the page's own script (window.pageWord). */
window.pageWord = (key) => (T[lang] && T[lang][key] !== undefined ? T[lang][key] : T.de[key]);
window.pageLang = () => lang;

function setLang(next) {
  lang = next;
  const t = T[next];
  document.documentElement.lang = next;
  document.documentElement.dir = next === "he" ? "rtl" : "ltr";
  if (t.title) document.title = t.title;
  document.querySelectorAll("[data-t]").forEach((el) => {
    const value = t[el.dataset.t] ?? T.de[el.dataset.t];
    if (value === undefined) return;
    if (el.hasAttribute("data-html")) el.innerHTML = value; else el.textContent = value;
  });
  document.querySelectorAll("[data-t-placeholder]").forEach((el) => el.setAttribute("placeholder", t[el.dataset.tPlaceholder] ?? T.de[el.dataset.tPlaceholder] ?? ""));
  document.querySelectorAll(".langs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === next)));
  document.querySelectorAll("[data-demo]").forEach((a) => (a.href = DEMO + "/demo?lang=" + next));
  try { localStorage.setItem("memories-lang", next); } catch {}
  document.dispatchEvent(new CustomEvent("pagelang", { detail: next }));
}
document.querySelectorAll(".langs button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));

// A link may ask for a language (?lang=he), as the confirmation email does; otherwise the reader's last choice.
let asked = new URLSearchParams(location.search).get("lang");
if (!asked) { try { asked = localStorage.getItem("memories-lang"); } catch {} }
setLang(asked && T[asked] ? asked : "de");
