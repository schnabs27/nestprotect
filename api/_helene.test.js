// Run with: node --test api/_helene.test.js   (Vercel ignores files starting with "_")
import test from "node:test";
import assert from "node:assert/strict";
import { lock, unlock } from "./_routines.js";
import { POST } from "./helene.js";
import { dinnerWeek } from "../public/helene/dinner.js";
import { chicagoDate, shoppingList } from "../public/helene/state.js";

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

test("viewers use the passcode, and only administrators can manage the menu", async () => {
  assert.equal((await send({ key: "no" })).error, "key");
  assert.equal((await send({ passcode: "no" })).error, "passcode");
  assert.equal((await send({ pin: "9" })).error, "pin");
  assert.equal((await send({ ops: [{ type: "remove", cat: "lunch", name: "Croissant" }] })).error, "pin");
  assert.equal((await send({ ops: [{ type: "default", meal: "breakfast", value: "breakfast|Egg", on: true, date: today }] })).error, "pin");
  assert.equal((await send({ passcode: undefined, pin: "0000" })).status, 200);
  assert.equal((await send({ key: "no", pin: "0000" })).error, "key");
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

test("events cover today plus 6 days, and only today's address means waffles", async () => {
  const on = (days) => new Date(Date.parse(now) + days * 86400000).toISOString();
  events = [-1, 0, 1, 6, 7].map((d) => ({ title: `Day ${d}`, start: on(d), location: d === 1 ? "1 Clinic Way" : "", allDay: false }));
  const res = await send();
  assert.deepEqual(res.week.map((e) => e.title), ["Day 0", "Day 1", "Day 6"]);
  assert.deepEqual(res.events.map((e) => e.title), ["Day 0"]);
  assert.equal(res.waffleDay, false);
  assert.ok(!JSON.stringify(res).includes("Clinic"));
});

test("the routines text only unlocks with the right secret", async () => {
  const locked = lock("# Morning\n* Towel", "right");
  assert.equal(unlock("right", locked), "# Morning\n* Towel");
  assert.equal(unlock("wrong", locked), null);
  assert.ok(!Buffer.from(locked, "base64").includes("Towel"));
  const res = await send(); // the test secret isn't the real one, so the rest must still load
  assert.equal(res.routines, null);
  assert.equal(res.status, 200);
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
    store.state.menu.lunch.push({ name: "Bagel" });
    store.version += 1;
  };
  await send({ ops: [pick("breakfast|Cereal")] });
  assert.ok(store.state.menu.lunch.some((i) => i.name === "Bagel"));
  assert.deepEqual(store.state.day.picks.breakfast, ["breakfast|Egg", "breakfast|Cereal"]);
});

test("removing an item also removes its picks", async () => {
  await send({ ops: [pick("breakfast|Egg")] });
  const res = await send({ pin: "0000", ops: [{ type: "remove", cat: "breakfast", name: "Egg" }] });
  assert.deepEqual(res.state.day.picks.breakfast, []);
});

const names = (state, got) => shoppingList(state).filter((i) => i.got === got).map((i) => i.name);

test("out of stock goes to Need It, and checking it off puts it back on the menu", async () => {
  let res = await send({ pin: "0000", ops: [{ type: "set", cat: "lunch", name: "Tuna", field: "out", value: true }] });
  assert.deepEqual(names(res.state, false), ["Tuna"]);
  res = await send({ ops: [{ type: "got", cat: "lunch", name: "Tuna", on: true }] });
  assert.deepEqual(names(res.state, true), ["Tuna"]);
  assert.ok(!res.state.menu.lunch.find((i) => i.name === "Tuna").out);
  res = await send({ ops: [{ type: "got", cat: "lunch", name: "Tuna", on: false }] });
  assert.deepEqual(names(res.state, false), ["Tuna"]);
});

test("viewers can add to the list, but can't mark an unlisted item out of stock with a checkbox", async () => {
  const res = await send({ ops: [
    { type: "need", cat: "lunch", name: "Bagel" },
    { type: "got", cat: "lunch", name: "Cheddar cheese", on: false },
  ] });
  assert.deepEqual(names(res.state, false), ["Bagel"]);
});

test("a spoken request can be checked off, moved to the menu, and cleared", async () => {
  let res = await send({ ops: [{ type: "request", name: "Strawberries" }, { type: "request", name: "strawberries" }, { type: "request", name: "Ice cream" }] });
  assert.deepEqual(names(res.state, false), ["Strawberries", "Ice cream"]);
  res = await send({ ops: [{ type: "requestGot", name: "Strawberries", on: true }, { type: "requestCat", name: "Strawberries", cat: "snack" }] });
  assert.deepEqual(names(res.state, true), ["Strawberries"]);
  assert.ok(res.state.menu.snack.some((i) => i.name === "Strawberries" && !i.out));
  assert.equal((await send({ ops: [{ type: "clearGot" }] })).error, "pin");
  res = await send({ pin: "0000", ops: [{ type: "clearGot" }, { type: "requestRemove", name: "Ice cream" }] });
  assert.deepEqual(shoppingList(res.state), []);
  assert.ok(res.state.menu.snack.some((i) => i.name === "Strawberries"));
});

test("items saved in the old lunch groups move to Lunch with their stock and picks", async () => {
  const old = {
    protein: [{ name: "Tuna", out: true }, { name: "Brisket", location: "freezer" }], vegetable: [{ name: "Cucumber", got: true }],
    dairy: [], bread: [{ name: "Bagel", useFirst: true }], breakfast: [{ name: "Egg" }], drinks: [], snack: [], dessert: [],
    requests: [{ name: "Ice cream" }],
  };
  store = { version: 1, state: { menu: structuredClone(old), day: { date: today, defaults: {}, picks: { lunch: ["bread|Bagel"] } } } };
  let { state } = await send();
  assert.deepEqual(state.menu.lunch, [{ name: "Tuna", out: true }, { name: "Brisket", location: "freezer" }, { name: "Cucumber", got: true }, { name: "Bagel", useFirst: true }]);
  assert.deepEqual(state.day.picks.lunch, ["lunch|Bagel"]);
  assert.deepEqual(names(state, false), ["Tuna", "Ice cream"]);
  await send({ ops: [{ type: "got", cat: "lunch", name: "Tuna", on: true }] });
  // The old groups stay as they were, for the version of the site still using them.
  for (const key of Object.keys(old).filter((k) => k !== "requests")) assert.deepEqual(store.state.menu[key], old[key]);
  ({ state } = await send());
  assert.ok(!state.menu.lunch[0].out);
});

test("dinner starts with the standard week, and only administrators can change it", async () => {
  const change = [{ type: "add", cat: "dinner", name: "Lasagna" }, { type: "plan", day: "Monday", name: "Lasagna", on: true }, { type: "plan", day: "Monday", name: "Meatloaf", on: false }];
  assert.equal((await send({ ops: change.slice(1) })).error, "pin");
  let { state } = await send({ pin: "0000", ops: change });
  assert.deepEqual(state.menu.plan.Monday, ["Mashed potatoes", "Lasagna"]);
  ({ state } = await send({ pin: "0000", ops: [{ type: "remove", cat: "dinner", name: "Lasagna" }] }));
  assert.deepEqual(state.menu.plan.Monday, ["Mashed potatoes"]);
  ({ state } = await send({ pin: "0000", ops: [{ type: "planReset" }] }));
  assert.deepEqual(state.menu.plan.Monday, ["Meatloaf", "Mashed potatoes"]);
});

test("the dinner week runs Sunday to Saturday with today marked", () => {
  const week = dinnerWeek({ Sunday: ["Salmon"] }, "2026-12-30");
  assert.deepEqual([week[0].day, week[0].dishes, week[6].day], ["Sunday", ["Salmon"], "Saturday"]);
  assert.deepEqual(week.filter((d) => d.today).map((d) => d.day), ["Wednesday"]);
});
