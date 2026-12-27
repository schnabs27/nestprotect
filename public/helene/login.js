// Sign-in screens. Viewers use the family passcode, administrators use the PIN.
// The server checks both, so nothing here is the real protection.

const PASS = "helene-passcode", PIN = "helene-pin";
export const read = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
export const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage is off */ } };

let passcode = read(PASS), pin = read(PIN);
export const session = () => (pin ? { pin } : { passcode });

const gate = document.getElementById("gate");
const app = document.getElementById("app");
const setPin = (value) => write(PIN, pin = value);
const setPasscode = (value) => write(PASS, passcode = value);

// reason: "key", "choose", "passcode" or "pin". done() loads the page again.
export function showGate(reason, done, failed = false) {
  app.hidden = true;
  gate.hidden = false;
  if (reason === "key") {
    gate.innerHTML = `<h1>Private page</h1><p class="sub">Please open this page with the family link.</p>`;
  } else if (reason === "choose") {
    showChoices(done);
  } else {
    // A code that didn't work must not be sent again.
    if (failed && reason === "pin") setPin("");
    if (failed && reason === "passcode") setPasscode("");
    showForm(reason, done, failed);
  }
}

function showChoices(done) {
  const canGoBack = pin || (passcode && document.body.dataset.manage !== "true");
  gate.innerHTML = `<h1>Welcome</h1>
    <button class="big" data-as="viewer">Log in as a viewer</button>
    <button class="big light" data-as="admin">Log in as an administrator</button>
    ${canGoBack ? `<button class="back-button">← Go back</button>` : ""}`;
  gate.querySelector("[data-as=viewer]").addEventListener("click", () => {
    if (!passcode) return showGate("passcode", done);
    setPin("");
    leave(done);
  });
  gate.querySelector("[data-as=admin]").addEventListener("click", () => {
    if (pin) leave(done);
    else showGate("pin", done);
  });
  gate.querySelector(".back-button")?.addEventListener("click", done);
}

// Someone who is now a viewer can't stay on an administrator page.
function leave(done) {
  if (!pin && document.body.dataset.manage === "true") location.href = "/helene/";
  else done();
}

function showForm(reason, done, failed) {
  const isPin = reason === "pin";
  gate.innerHTML = `<form>
    <h1>${isPin ? "Administrator" : "Viewer"}</h1>
    <label class="sub" for="code">${isPin ? "Enter the PIN" : "Enter the family passcode"}</label>
    <input id="code" type="${isPin ? "password" : "text"}"
      autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required>
    <p class="error" role="alert">${failed ? "That didn't match. Please try again." : ""}</p>
    <button class="big">Log in</button>
    <button class="back-button" type="button">← Go back</button>
  </form>`;
  gate.querySelector(".back-button").addEventListener("click", () => showGate("choose", done));
  gate.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const value = gate.querySelector("#code").value.trim();
    if (!value) return;
    gate.querySelector(".big").disabled = true;
    if (isPin) setPin(value);
    else {
      setPin("");
      setPasscode(value);
    }
    leave(done);
  });
}
