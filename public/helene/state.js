// Menu data and rules, shared by the pages and by api/helene.js.
// This repository is public: never put the calendar address, key, passcode or PIN here.

import { applyPlan, standardDishes, standardWeek } from "./dinner.js";

export const TIMEZONE = "America/Chicago";

export const CATEGORIES = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "snack", label: "Snack" },
  { key: "dinner", label: "Dinner" },
  { key: "drinks", label: "Drinks" },
  { key: "dessert", label: "Dessert" },
];

// Meals Helene picks from. Dinner is planned by the week instead: see dinner.js.
export const MEALS = [
  { id: "breakfast", title: "Breakfast", time: "About 8:00 AM" },
  { id: "drinks", title: "Drinks" },
  { id: "lunch", title: "Lunch", time: "About 1:00 PM" },
  { id: "snack", title: "Afternoon snack", time: "About 4:00 PM" },
  { id: "dessert", title: "Dessert" },
];

const DEFAULT_MENU = {
  breakfast: ["Waffle", "Dollar pancakes", "Egg", "Cereal"],
  drinks: ["Water", "Coconut water", "Orange juice"],
  lunch: ["Tuna", "Salmon", "Meatballs", "Butternut squash", "Zucchini", "Cucumber",
    "Cheddar cheese", "Whipped cottage cheese", "Croissant"],
  snack: ["Crackers", "Bamba", "Puffs", "Cheese puffs", "Cookie", "Cereal", "Apple"],
  dinner: standardDishes(),
  dessert: ["Chocolate", "Cookies"],
};

// Lunch used to be stored as these four groups. They are read once to fill Lunch,
// then kept as they were so an older version of the site never loses them.
const OLD_LUNCH = ["protein", "vegetable", "dairy", "bread"];

const LOCATIONS = ["", "fridge", "freezer"];
const MAX_REQUESTS = 40; // the Google script can only store a small list

// Changes anyone signed in may make. Everything else needs an administrator.
export const VIEWER_OPS = ["pick", "need", "got", "request", "requestGot", "requestCat", "requestRemove"];

export function chicagoDate(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// Joins the four old groups into one Lunch list, keeping stock and other details.
function oldLunch(saved) {
  if (!OLD_LUNCH.some((key) => saved?.[key])) return null;
  const lunch = [];
  for (const item of OLD_LUNCH.flatMap((key) => saved[key] ?? [])) {
    if (!lunch.some((i) => i.name.toLowerCase() === item.name.toLowerCase())) lunch.push(structuredClone(item));
  }
  return lunch;
}

// Fills in the starting menu, and clears the picks when a new day begins.
export function normalize(saved, today) {
  const menu = {};
  for (const key of OLD_LUNCH) if (saved?.menu?.[key]) menu[key] = structuredClone(saved.menu[key]);
  for (const { key } of CATEGORIES) {
    const items = saved?.menu?.[key] ?? (key === "lunch" ? oldLunch(saved?.menu) : null);
    menu[key] = items ? structuredClone(items) : DEFAULT_MENU[key].map((name) => ({ name }));
  }
  menu.plan = structuredClone(saved?.menu?.plan ?? standardWeek());
  // Requests sit inside the menu because the Google script stores only "menu" and "day".
  menu.requests = structuredClone(saved?.menu?.requests ?? []);
  const day = saved?.day?.date === today
    ? structuredClone(saved.day)
    : { date: today, defaults: {}, picks: {} };
  for (const picks of [day.defaults, day.picks]) {
    if (picks.lunch) picks.lunch = picks.lunch.map((v) => v.replace(/^(protein|vegetable|dairy|bread)\|/, "lunch|"));
  }
  return { menu, day };
}

// Helene's own picks for a meal, or the family's selections until she changes one.
export function picksFor(state, mealId) {
  return state.day.picks[mealId] ?? state.day.defaults[mealId] ?? [];
}

// Every choice a meal offers today.
export function entriesFor(state, meal, waffleDay = false) {
  const list = state.menu[meal.id]
    .filter((i) => !i.out)
    .sort((a, b) => (b.useFirst ? 1 : 0) - (a.useFirst ? 1 : 0))
    .map((item) => ({ value: `${meal.id}|${item.name}`, item }));
  return meal.id === "breakfast" && waffleDay ? list.filter((e) => e.item.name === "Waffle") : list;
}

const withValue = (list, value, on) => {
  const rest = list.filter((v) => v !== value);
  return on ? [...rest, value] : rest;
};

function setPick(state, op) {
  const meal = MEALS.find((m) => m.id === op.meal);
  // A tap from a page left open overnight must not land on the new day.
  if (!meal || op.date !== state.day.date) return;
  if (!entriesFor(state, meal).some((e) => e.value === op.value)) return;
  const { defaults, picks } = state.day;
  if (op.type === "pick") {
    picks[meal.id] = withValue(picksFor(state, meal.id), op.value, op.on === true);
    return;
  }
  defaults[meal.id] = withValue(defaults[meal.id] ?? [], op.value, op.on === true);
  if (picks[meal.id]) picks[meal.id] = withValue(picks[meal.id], op.value, op.on === true);
}

function removeItem(state, items, index) {
  const [item] = items.list.splice(index, 1);
  const value = `${items.cat}|${item.name}`;
  if (items.cat === "dinner") {
    const { plan } = state.menu;
    for (const day of Object.keys(plan)) plan[day] = plan[day].filter((name) => name !== item.name);
  }
  for (const picks of [state.day.defaults, state.day.picks]) {
    for (const meal of Object.keys(picks)) {
      picks[meal] = picks[meal].filter((v) => v !== value);
    }
  }
}

// Out of stock means "Need It" on the Shopping List. Back in stock means "Got It".
function setOut(item, out) {
  if (out) {
    item.out = true;
    delete item.got;
  } else if (item.out) {
    delete item.out;
    item.got = true;
  }
}

// Everything on the Shopping List: menu items first, then spoken requests.
export function shoppingList(state) {
  const items = CATEGORIES.flatMap(({ key, label }) => state.menu[key]
    .filter((i) => i.out || i.got)
    .map((i) => ({ name: i.name, cat: key, label, got: !i.out })));
  return [...items, ...state.menu.requests.map((r) => ({ name: r.name, request: true, fromList: Boolean(r.fromList), got: Boolean(r.got) }))];
}

function applyRequest(state, op, name) {
  const { requests } = state.menu;
  const index = requests.findIndex((r) => r.name.toLowerCase() === name.toLowerCase());
  if (op.type === "request") {
    if (index !== -1) delete requests[index].got;
    else if (name) {
      const oldest = requests.findIndex((r) => r.got);
      if (requests.length >= MAX_REQUESTS) requests.splice(Math.max(oldest, 0), 1);
      requests.push(op.fromList === true ? { name, fromList: true } : { name });
    }
  } else if (index === -1) {
    return;
  } else if (op.type === "requestGot") {
    if (op.on === true) requests[index].got = true;
    else delete requests[index].got;
  } else if (op.type === "requestRemove") {
    requests.splice(index, 1);
  } else if (op.type === "requestCat" && CATEGORIES.some((c) => c.key === op.cat)) {
    // Choosing a category turns the request into a normal menu item.
    const [request] = requests.splice(index, 1);
    const item = { name: request.name.slice(0, 40), out: true };
    if (request.got) setOut(item, false);
    const same = state.menu[op.cat].find((i) => i.name.toLowerCase() === item.name.toLowerCase());
    if (!same) state.menu[op.cat].push(item);
    else if (!request.got) setOut(same, true);
  }
}

function clearGot(state) {
  for (const { key } of CATEGORIES) state.menu[key].forEach((i) => { delete i.got; });
  state.menu.requests = state.menu.requests.filter((r) => !r.got);
}

// Applies one change in place. Anything unknown or out of date is ignored.
export function applyOp(state, op) {
  if (op?.type === "pick" || op?.type === "default") return setPick(state, op);
  if (op?.type === "clearGot") return clearGot(state);
  if (op?.type === "plan" || op?.type === "planReset") return applyPlan(state.menu, op);
  if (typeof op?.type === "string" && op.type.startsWith("request")) {
    return typeof op.name === "string" ? applyRequest(state, op, op.name.trim().slice(0, 80)) : undefined;
  }
  if (!CATEGORIES.some((c) => c.key === op?.cat) || typeof op.name !== "string") return;
  const list = state.menu[op.cat];
  const name = op.name.trim().slice(0, 40);
  const index = list.findIndex((i) => i.name.toLowerCase() === name.toLowerCase());
  if (op.type === "add") {
    if (name && index === -1) list.push({ name });
  } else if (op.type === "need") {
    if (index !== -1) setOut(list[index], true);
    else if (name) list.push({ name, out: true });
  } else if (index === -1) {
    return;
  } else if (op.type === "remove") {
    removeItem(state, { cat: op.cat, list }, index);
  } else if (op.type === "got") {
    if (list[index].out || list[index].got) setOut(list[index], op.on !== true);
  } else if (op.type === "set" && op.field === "out") {
    setOut(list[index], op.value === true);
  } else if (op.type === "set" && op.field === "useFirst") {
    if (op.value === true) list[index].useFirst = true;
    else delete list[index].useFirst;
  } else if (op.type === "set" && op.field === "location" && LOCATIONS.includes(op.value)) {
    if (op.value) list[index].location = op.value;
    else delete list[index].location;
  }
}
