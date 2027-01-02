// Pieces used on more than one /helene page.
import { CATEGORIES } from "./state.js";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const categoryOptions = () => CATEGORIES.map((c) => `<option value="${c.key}">${esc(c.label)}</option>`).join("");

const PAGES = [
  { file: "", label: "Today" },
  { file: "menu.html", label: "Menu" },
  { file: "shopping.html", label: "Shopping List" },
  { file: "routines.html", label: "Routines" },
  { file: "manage.html", label: "Manage Menu", admin: true },
];

// Large buttons for every page this person can open.
export function drawFooter(key, admin, switchUser) {
  const link = (file) => `/helene/${file}?k=${encodeURIComponent(key)}`;
  document.querySelectorAll("a[data-page]").forEach((a) => { a.href = link(a.dataset.page); });
  const here = location.pathname.replace(/^\/helene\/?/, "").replace("index.html", "");
  const footer = document.getElementById("footer");
  footer.innerHTML = `<nav aria-label="Pages">${PAGES.filter((p) => admin || !p.admin).map((p) => `
    <a href="${link(p.file)}" ${p.file === here ? 'aria-current="page"' : ""}>${p.label}</a>`).join("")}
  </nav><button>Switch user</button>`;
  footer.querySelector("button").addEventListener("click", switchUser);
}

export function addItemForm(form, onAdd) {
  form.innerHTML = `
    <input type="text" placeholder="Name of item" aria-label="Name of item" maxlength="40" required>
    <select aria-label="Category">${categoryOptions()}</select>
    <button>Add</button>`;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = form.querySelector("input");
    if (!input.value.trim()) return;
    onAdd(form.querySelector("select").value, input.value.trim());
    input.value = "";
  });
}
