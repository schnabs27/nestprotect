// Private link, passcode, loading and saving for the /helene pages.
import { applyOp } from "./state.js";

const KEY = "helene-key", PASS = "helene-passcode", PIN = "helene-pin";
const read = (store, k) => { try { return store.getItem(k) || ""; } catch { return ""; } };
const write = (store, k, v) => { try { store.setItem(k, v); } catch { /* storage is off */ } };

const url = new URL(location.href);
const key = url.searchParams.get("k") || read(localStorage, KEY);
if (key) {
  write(localStorage, KEY, key);
  // Keep the key in the address so "Add to Home Screen" saves a working link.
  if (!url.searchParams.has("k")) {
    url.searchParams.set("k", key);
    history.replaceState(null, "", url);
  }
}
document.querySelectorAll("a[data-page]").forEach((a) => {
  a.href = `/helene/${a.dataset.page}?k=${encodeURIComponent(key)}`;
});

let passcode = read(localStorage, PASS);
let pin = read(sessionStorage, PIN);
const managing = document.body.dataset.manage === "true";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function call(ops) {
  const res = await fetch("/api/helene", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, passcode, ...(managing ? { pin } : {}), ...(ops ? { ops } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error("helene"), { reason: data.error });
  return data;
}

const gate = document.getElementById("gate");
const app = document.getElementById("app");

function showGate(reason) {
  app.hidden = true;
  gate.hidden = false;
  if (reason === "key") {
    gate.innerHTML = `<h1>Private page</h1><p class="sub">Please open this page with the family link.</p>`;
    return;
  }
  const isPin = reason === "pin";
  const tried = isPin ? pin : passcode;
  gate.innerHTML = `<form>
    <h1>${isPin ? "Manage menu" : "Welcome"}</h1>
    <label class="sub" for="code">${isPin ? "Enter the PIN" : "Enter the family passcode"}</label>
    <input id="code" type="${isPin ? "password" : "text"}" ${isPin ? 'inputmode="numeric"' : ""}
      autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required>
    <p class="error" role="alert">${tried ? "That didn't match. Please try again." : ""}</p>
    <button class="big">Open</button>
  </form>`;
  gate.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const value = gate.querySelector("#code").value;
    gate.querySelector("button").disabled = true;
    if (isPin) write(sessionStorage, PIN, pin = value);
    else write(localStorage, PASS, passcode = value);
    refresh();
  });
}

// view: the last data from the server, plus any taps not saved yet.
export const view = { data: null, loadFailed: false, saveFailed: false };
let render = () => {};
let pending = [], saving = false, retry;

export async function refresh() {
  if (saving || pending.length) return;
  if (!key) return showGate("key");
  if (!passcode) return showGate("passcode");
  if (managing && !pin) return showGate("pin");
  try {
    const data = await call();
    if (saving || pending.length) return; // a newer tap is on its way
    view.data = data;
    view.loadFailed = false;
  } catch (e) {
    if (["key", "passcode", "pin"].includes(e.reason)) return showGate(e.reason);
    view.loadFailed = true;
  }
  gate.hidden = true;
  app.hidden = false;
  render();
}

async function flush() {
  if (saving || !pending.length) return;
  clearTimeout(retry);
  saving = true;
  const batch = pending.slice(0, 50);
  try {
    const { date, state } = await call(batch);
    pending = pending.slice(batch.length);
    pending.forEach((op) => applyOp(state, op));
    if (date !== view.data.date) Object.assign(view.data, { events: null, waffleDay: false });
    Object.assign(view.data, { date, state });
    view.saveFailed = false;
  } catch (e) {
    view.saveFailed = true;
    retry = setTimeout(flush, 15000);
  }
  saving = false;
  render();
  if (!view.saveFailed) {
    if (pending.length) flush();
    else if (view.data.events === null) refresh();
  }
}

// Shows the change right away, then saves it for every device.
export function change(op) {
  const full = { ...op, date: view.data.date };
  applyOp(view.data.state, full);
  pending.push(full);
  render();
  flush();
}

export function start(renderPage, everyMinutes) {
  render = renderPage;
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, everyMinutes * 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}

export function statusHTML() {
  if (view.saveFailed) return `<div class="notice" role="status">Your last change isn't saved yet. Trying again.</div>`;
  if (view.loadFailed && view.data) return `<div class="notice" role="status">Can't update right now. This may be out of date.</div>`;
  return "";
}
