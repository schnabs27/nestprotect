// The weekly dinner plan. Each day lists dish names from the Dinner category.

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const STANDARD_WEEK = {
  Sunday: ["Salmon", "Spinach", "Butternut Squash"],
  Monday: ["Meatloaf", "Mashed potatoes"],
  Tuesday: ["Chinese Cashew Shrimp", "Green beans"],
  Wednesday: ["Tex-Mex Cod", "Cucumber"],
  Thursday: ["Chicken Pot Pie", "Broccoli"],
  Friday: ["Pizza", "Cucumber"],
  Saturday: ["Shawarma Chicken", "Green beans"],
};

export const standardWeek = () => structuredClone(STANDARD_WEEK);
export const standardDishes = () => [...new Set(DAYS.flatMap((d) => STANDARD_WEEK[d]))];

// Sunday to Saturday, with the given "YYYY-MM-DD" date marked as today.
export function dinnerWeek(plan, date) {
  const today = new Date(`${date}T00:00:00Z`).getUTCDay();
  return DAYS.map((day, i) => ({ day, today: i === today, dishes: plan[day] ?? [] }));
}

// Adds or removes one dish on one day, or goes back to the standard week.
export function applyPlan(menu, op) {
  if (op.type === "planReset") {
    menu.plan = standardWeek();
    for (const name of standardDishes()) {
      if (!menu.dinner.some((i) => i.name.toLowerCase() === name.toLowerCase())) menu.dinner.push({ name });
    }
    return;
  }
  if (!DAYS.includes(op.day) || !menu.dinner.some((i) => i.name === op.name)) return;
  const rest = (menu.plan[op.day] ?? []).filter((n) => n !== op.name);
  menu.plan[op.day] = op.on === true ? [...rest, op.name] : rest;
}
