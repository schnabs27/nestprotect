// Menu data and rules, shared by the pages and by api/helene.js.
// This repository is public: never put the calendar address, key, passcode or PIN here.

export const TIMEZONE = "America/Chicago";

export const CATEGORIES = [
  { key: "breakfast", label: "Breakfast" },
  { key: "drinks", label: "Drinks" },
  { key: "protein", label: "Protein" },
  { key: "vegetable", label: "Vegetables" },
  { key: "dairy", label: "Dairy" },
  { key: "bread", label: "Bread" },
  { key: "snack", label: "Afternoon snack" },
  { key: "dessert", label: "Dessert" },
];

const MAIN = ["protein", "vegetable", "dairy", "bread"];
export const MEALS = [
  { id: "breakfast", title: "Breakfast", cats: ["breakfast"] },
  { id: "drinks", title: "Drinks", cats: ["drinks"] },
  { id: "lunch", title: "Lunch", time: "About 1:00 PM", cats: MAIN },
  { id: "snack", title: "Afternoon snack", cats: ["snack"] },
  { id: "dinner", title: "Dinner", time: "About 7:00 PM", cats: MAIN },
  { id: "dessert", title: "Dessert", cats: ["dessert"] },
];

const DEFAULT_MENU = {
  breakfast: ["Waffle", "Dollar pancakes", "Egg", "Cereal"],
  drinks: ["Water", "Coconut water", "Orange juice"],
  protein: ["Tuna", "Salmon", "Meatballs"],
  vegetable: ["Butternut squash", "Zucchini", "Cucumber"],
  dairy: ["Cheddar cheese", "Whipped cottage cheese"],
  bread: ["Croissant"],
  snack: ["Crackers", "Bamba", "Puffs", "Cheese puffs", "Cookie", "Cereal", "Apple"],
  dessert: ["Chocolate", "Cookies"],
};

const FLAGS = ["out", "useFirst", "soft"];
const LOCATIONS = ["", "fridge", "freezer"];

export function chicagoDate(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// Fills in the starting menu, and clears the picks when a new day begins.
export function normalize(saved, today) {
  const menu = {};
  for (const { key } of CATEGORIES) {
    menu[key] = saved?.menu?.[key]
      ? structuredClone(saved.menu[key])
      : DEFAULT_MENU[key].map((name) => ({ name }));
  }
  const day = saved?.day?.date === today
    ? structuredClone(saved.day)
    : { date: today, defaults: {}, picks: {} };
  return { menu, day };
}

// Helene's own picks for a meal, or the family's selections until she changes one.
export function picksFor(state, mealId) {
  return state.day.picks[mealId] ?? state.day.defaults[mealId] ?? [];
}

// Every choice a meal offers today.
export function entriesFor(state, meal, waffleDay = false) {
  const visible = (cat) => state.menu[cat]
    .filter((i) => !i.out)
    .sort((a, b) => (b.useFirst ? 1 : 0) - (a.useFirst ? 1 : 0));
  const list = [];
  for (const cat of meal.cats) {
    for (const item of visible(cat)) list.push({ value: `${cat}|${item.name}`, cat, item, soft: false });
  }
  if (meal.id === "dinner") {
    for (const cat of meal.cats) {
      for (const item of visible(cat).filter((i) => i.soft)) {
        list.push({ value: `soft:${cat}|${item.name}`, cat, item, soft: true });
      }
    }
  }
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
  for (const picks of [state.day.defaults, state.day.picks]) {
    for (const meal of Object.keys(picks)) {
      picks[meal] = picks[meal].filter((v) => v !== value && v !== `soft:${value}`);
    }
  }
}

// Applies one change in place. Anything unknown or out of date is ignored.
export function applyOp(state, op) {
  if (op?.type === "pick" || op?.type === "default") return setPick(state, op);
  if (!CATEGORIES.some((c) => c.key === op?.cat) || typeof op.name !== "string") return;
  const list = state.menu[op.cat];
  const name = op.name.trim().slice(0, 40);
  const index = list.findIndex((i) => i.name.toLowerCase() === name.toLowerCase());
  if (op.type === "add") {
    if (name && index === -1) list.push({ name });
  } else if (index === -1) {
    return;
  } else if (op.type === "remove") {
    removeItem(state, { cat: op.cat, list }, index);
  } else if (op.type === "set" && FLAGS.includes(op.field)) {
    if (op.value === true) list[index][op.field] = true;
    else delete list[index][op.field];
  } else if (op.type === "set" && op.field === "location" && LOCATIONS.includes(op.value)) {
    if (op.value) list[index].location = op.value;
    else delete list[index].location;
  }
}
