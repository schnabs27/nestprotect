// The shaded "Add Item" section on the Menu and Shopping List pages.
// Everything added here goes on the Shopping List.

import { change } from "./shared.js";
import { addItemForm } from "./ui.js";
import { startVoice } from "./voice.js";

// voiceExtra: more details to save with each spoken item.
export function startAddPanel(voiceExtra) {
  const panel = document.getElementById("addPanel");
  panel.innerHTML = `<h2>Add Item</h2>
    <form class="add-row" id="add"></form>
    <p class="add-status" id="addStatus" role="status"></p>
    <section id="voice"></section>`;
  addItemForm(document.getElementById("add"), (cat, name) => {
    change({ type: "need", cat, name });
    document.getElementById("addStatus").textContent = `Added to the Shopping List: ${name}`;
  });
  startVoice("Add Item by Voice", voiceExtra);
}
