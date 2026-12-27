// Tap, speak, and the words go on the Shopping List. Used on the Menu and Shopping List pages.
// The browser turns speech into text (Apple or Google does this on most devices).
// We only ever store the text.

import { change, view } from "./shared.js";

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const isApple = /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
const GIVE_UP_MS = 15000;
const $ = (id) => document.getElementById(id);

// iOS 27 can stop hearing after the first request. Speaking a short prompt before
// each one avoids that (https://bugs.webkit.org/show_bug.cgi?id=321436).
function promptAloud() {
  if (!isApple || !window.speechSynthesis) return Promise.resolve();
  return new Promise((resolve) => {
    const words = new SpeechSynthesisUtterance("What would you like?");
    words.onend = words.onerror = resolve;
    setTimeout(resolve, 4000);
    speechSynthesis.speak(words);
  });
}

// Resolves with what was heard ("" for nothing), or rejects with the error name.
function listen(onReady) {
  return new Promise((resolve, reject) => {
    const recognition = new Recognition();
    let heard = "";
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.onresult = (e) => {
      heard = [...e.results].map((r) => r[0].transcript).join(" ").trim();
      if ([...e.results].every((r) => r.isFinal)) resolve(heard);
    };
    recognition.onerror = (e) => (e.error === "no-speech" ? resolve("") : reject(e.error));
    recognition.onend = () => resolve(heard);
    // Do not call stop() or abort() here: on iOS that can break the next request.
    setTimeout(() => resolve(heard), GIVE_UP_MS);
    recognition.start();
    onReady();
  });
}

const tidy = (text) => {
  const clean = text.replace(/\s+/g, " ").replace(/[.!?\s]+$/, "").slice(0, 80);
  return clean.charAt(0).toUpperCase() + clean.slice(1);
};

const sectionHTML = (title) => `<h2>${title}</h2>
  <button class="mic" id="mic">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>
    <span id="micLabel">Tap and speak</span>
  </button>
  <p id="voiceStatus" role="status"></p>
  <button class="big light" id="undo" hidden>That's not right</button>
  <form class="add-row" id="typed" hidden>
    <label class="sub" for="typedName">You can also tap this box, then tap the microphone on the keyboard.</label>
    <input type="text" id="typedName" maxlength="80" required>
    <button>Add</button>
  </form>`;

// extra: more details to save with each request.
export function startVoice(title, extra = {}) {
  let last = "", isNew = false, busy = false;
  $("voice").innerHTML = sectionHTML(title);

  function show(label, status, listening = false) {
    $("micLabel").textContent = label;
    $("voiceStatus").textContent = status;
    $("mic").classList.toggle("listening", listening);
  }

  function add(text) {
    last = tidy(text);
    isNew = !view.data.state.menu.requests.some((r) => r.name.toLowerCase() === last.toLowerCase());
    change({ type: "request", name: last, ...extra });
    show("Tap and speak", `Added to the Shopping List: ${last}`);
    $("undo").hidden = false;
  }

  $("mic").addEventListener("click", async () => {
    if (busy) return;
    $("undo").hidden = true;
    if (!Recognition) {
      show("Tap and speak", "This device can't listen from this button.");
      $("typed").hidden = false;
      $("typedName").focus();
      return;
    }
    busy = true;
    show("One moment…", "", true);
    try {
      await promptAloud();
      const text = tidy(await listen(() => show("Listening…", "Say what you would like.", true)));
      if (text) add(text);
      else {
        show("Tap and speak", "I didn't hear anything. Please tap and try again.");
        $("typed").hidden = false;
      }
    } catch (error) {
      show("Tap and speak", error === "not-allowed" || error === "service-not-allowed"
        ? "The microphone is turned off for this page. Please ask Paige."
        : "That didn't work. Please tap and try again.");
      $("typed").hidden = false;
    }
    busy = false;
  });

  $("undo").addEventListener("click", () => {
    if (isNew) change({ type: "requestRemove", name: last }); // keep one that was already listed
    $("undo").hidden = true;
    show("Tap and speak", "Removed. Please tap and try again.");
  });

  $("typed").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = tidy($("typedName").value);
    if (text) add(text);
    $("typedName").value = "";
  });
}
