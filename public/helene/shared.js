// Private link, loading and saving for the /helene pages.
import { applyOp } from "./state.js";
import { read, session, showGate, write } from "./login.js";
import { drawFooter } from "./ui.js";

const KEY = "helene-key";

const url = new URL(location.href);
const key = url.searchParams.get("k") || read(KEY);
if (key) {
  write(KEY, key);
  // Keep the key in the address so "Add to Home Screen" saves a working link.
  if (!url.searchParams.has("k")) {
    url.searchParams.set("k", key);
    history.replaceState(null, "", url);
  }
}
const adminPage = document.body.dataset.manage === "true";
const app = document.getElementById("app");
const gate = document.getElementById("gate");
const SIGN_IN = ["key", "passcode", "pin"];

async function call(ops) {
  const res = await fetch("/api/helene", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, ...session(), ...(ops ? { ops } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error("helene"), { reason: data.error });
  return data;
}

// view: the last data from the server, plus any taps not saved yet.
export const view = { data: null, loadFailed: false, saveFailed: false };
let render = () => {};
let pending = [], saving = false, retry;

// signedIn: someone just logged in, so they always start on the Today page.
export async function refresh(signedIn = false) {
  if (saving || pending.length) return;
  const { pin, passcode } = session();
  if (!key) return showGate("key", refresh);
  if (adminPage && !pin && !signedIn) return showGate("pin", refresh);
  if (!pin && !passcode) return showGate("choose", refresh);
  try {
    const data = await call();
    if (saving || pending.length) return; // a newer tap is on its way
    view.data = data;
    view.loadFailed = false;
  } catch (e) {
    if (SIGN_IN.includes(e.reason)) return showGate(e.reason, refresh, true);
    view.loadFailed = true;
  }
  if (signedIn && !/^\/helene\/(index\.html)?$/.test(location.pathname)) {
    location.href = `/helene/?k=${encodeURIComponent(key)}`;
    return;
  }
  gate.hidden = true;
  app.hidden = false;
  drawFooter(key, Boolean(session().pin), () => showGate("choose", refresh));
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
    if (SIGN_IN.includes(e.reason)) { // the code was changed, so sign in again
      pending = [];
      saving = false;
      return showGate(e.reason, refresh, true);
    }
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
  // Leave the sign-in screen alone while someone is typing.
  const update = () => { if (!document.hidden && gate.hidden) refresh(); };
  setInterval(update, everyMinutes * 60000);
  document.addEventListener("visibilitychange", update);
}

export function statusHTML() {
  if (view.saveFailed) return `<div class="notice" role="status">Your last change isn't saved yet. Trying again.</div>`;
  if (view.loadFailed && view.data) return `<div class="notice" role="status">Can't update right now. This may be out of date.</div>`;
  return "";
}
