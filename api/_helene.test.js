// Run with: node --test api/_helene.test.js   (Vercel ignores files starting with "_")
import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "./helene.js";
import { chicagoDate } from "../public/helene/state.js";

const today = chicagoDate();
let store, events, beforeSave;
const now = new Date().toISOString();

test.beforeEach(() => {
  store = { state: null, version: 0 };
  events = [{ title: "Grandma visit", start: now, location: "", allDay: false }];
  beforeSave = null;
  Object.assign(process.env, {
    HELENE_SCRIPT_URL: "https://script.test/exec", HELENE_SCRIPT_SECRET: "s3cret",
    HELENE_LINK_KEY: "abc123", HELENE_PASSCODE: "Waffle", HELENE_PIN: "0000",
  });
  globalThis.fetch = async (_url, { body }) => {
    const req = JSON.parse(body);
    if (req.secret !== "s3cret") return Response.json({ error: "secret" });
    if (req.action === "load") return Response.json({ events, ...store });
    if (req.action === "state") return Response.json(store);
    beforeSave?.();
    beforeSave = null;
    if (req.version !== store.version) return Response.json({ conflict: true, ...store });
    store = { state: req.state, version: store.version + 1 };
    return Response.json({ ok: true });
  };
});

const send = async (extra) => {
  const res = await POST(new Request("https://x.test/api/helene", {
    method: "POST", body: JSON.stringify({ key: "abc123", passcode: "waffle ", ...extra }),
  }));
  return { status: res.status, ...(await res.json()) };
};
const pick = (value, on = true, date = today) => ({ type: "pick", meal: "breakfast", value, on, date });

test("needs the link key, then the passcode, then the PIN for changes to the menu", async () => {
  assert.equal((await send({ key: "no" })).error, "key");
  assert.equal((await send({ passcode: "no" })).error, "passcode");
  assert.equal((await send({ pin: "9" })).error, "pin");
  assert.equal((await send({ ops: [{ type: "remove", cat: "bread", name: "Croissant" }] })).error, "pin");
  assert.equal((await send({ ops: [{ type: "default", meal: "breakfast", value: "breakfast|Egg", on: true, date: today }] })).error, "pin");
  assert.equal((await send({ pin: "0000" })).status, 200);
});

test("refuses everything until the settings exist", async () => {
  process.env.HELENE_PASSCODE = "";
  assert.equal((await send({ passcode: "" })).status, 503);
});

test("an address means waffles only, and the address is never sent to the page", async () => {
  assert.equal((await send()).waffleDay, false);
  events[0].location = "1 Clinic Way";
  const res = await send();
  assert.equal(res.waffleDay, true);
  assert.ok(!JSON.stringify(res).includes("Clinic"));
});

test("a calendar failure is reported, not shown as an empty day", async () => {
  events = null;
  const res = await send();
  assert.equal(res.events, null);
  assert.ok(res.state.menu.breakfast.length);
});

test("picks sync, start from the family's selections, and reset each day", async () => {
  await send({ pin: "0000", ops: [{ type: "default", meal: "breakfast", value: "breakfast|Egg", on: true, date: today }] });
  await send({ ops: [pick("breakfast|Cereal")] });
  assert.deepEqual((await send()).state.day.picks.breakfast, ["breakfast|Egg", "breakfast|Cereal"]);
  await send({ ops: [pick("breakfast|Waffle", true, "2020-01-01")] });
  assert.equal((await send()).state.day.picks.breakfast.length, 2);
  store.state.day.date = "2020-01-01";
  assert.deepEqual((await send()).state.day, { date: today, defaults: {}, picks: {} });
});

test("two devices saving at once both keep their change", async () => {
  await send({ ops: [pick("breakfast|Egg")] });
  beforeSave = () => {
    store.state.menu.bread.push({ name: "Bagel" });
    store.version += 1;
  };
  await send({ ops: [pick("breakfast|Cereal")] });
  assert.ok(store.state.menu.bread.some((i) => i.name === "Bagel"));
  assert.deepEqual(store.state.day.picks.breakfast, ["breakfast|Egg", "breakfast|Cereal"]);
});

test("removing an item also removes its picks", async () => {
  await send({ ops: [pick("breakfast|Egg")] });
  const res = await send({ pin: "0000", ops: [{ type: "remove", cat: "breakfast", name: "Egg" }] });
  assert.deepEqual(res.state.day.picks.breakfast, []);
});
