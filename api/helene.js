// Vercel function behind /helene. It holds everything private, so the public
// pages never contain it. Set these in Vercel > Settings > Environment Variables:
//   HELENE_SCRIPT_URL     Google Apps Script web app address
//   HELENE_SCRIPT_SECRET  same value as SECRET in the Google script
//   HELENE_LINK_KEY       long random key carried in the private link
//   HELENE_PASSCODE       family passcode, for viewers
//   HELENE_PIN            PIN, for administrators
// Never log request bodies, events or menu data here.
import { createHash, timingSafeEqual } from "node:crypto";
import { unlock } from "./_routines.js";
import { VIEWER_OPS, applyOp, chicagoDate, normalize } from "../public/helene/state.js";

const MAX_OPS = 50;
const DAYS_SHOWN = 7; // today plus the next 6. The Google script sends the same 7 days.
const MAX_SAVE_TRIES = 4;

const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const tidy = (s) => (typeof s === "string" ? s.trim().toLowerCase() : "");
const digest = (s) => createHash("sha256").update(s).digest();
const matches = (given, expected) => timingSafeEqual(digest(tidy(given)), digest(tidy(expected)));

async function refuse(what) {
  await new Promise((r) => setTimeout(r, 700)); // slows down guessing
  return reply(401, { error: what });
}

async function callScript(payload) {
  const res = await fetch(process.env.HELENE_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, secret: process.env.HELENE_SCRIPT_SECRET }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error("script_failed");
  return data;
}

async function load(today) {
  const data = await callScript({ action: "load" });
  const last = new Date(`${today}T12:00:00Z`);
  last.setUTCDate(last.getUTCDate() + DAYS_SHOWN - 1);
  const lastDay = last.toISOString().slice(0, 10);
  const week = data.events?.map((e) => ({ ...e, date: chicagoDate(new Date(e.start)) }))
    .filter((e) => e.date >= today && e.date <= lastDay);
  const todays = week?.filter((e) => e.date === today);
  // Addresses stay on the server. The pages only learn whether there is one today.
  const forPage = (list) => list?.map(({ title, start, allDay, date }) => ({ title, start, allDay, date })) ?? null;
  return {
    date: today,
    events: forPage(todays), // today only: a page left open on an older version shows these as today's
    week: forPage(week),
    waffleDay: todays ? todays.some((e) => Boolean(e.location)) : false,
    routines: unlock(process.env.HELENE_SCRIPT_SECRET),
    state: normalize(data.state, today),
  };
}

async function save(ops, today) {
  let current = await callScript({ action: "state" });
  for (let i = 0; i < MAX_SAVE_TRIES; i++) {
    const state = normalize(current.state, today);
    ops.forEach((op) => applyOp(state, op));
    const result = await callScript({ action: "save", state, version: current.version });
    if (!result.conflict) return { date: today, state };
    current = result; // another device saved first, so redo the change on top of it
  }
  throw new Error("save_conflict");
}

export async function POST(request) {
  const env = process.env;
  const needed = ["HELENE_SCRIPT_URL", "HELENE_SCRIPT_SECRET", "HELENE_LINK_KEY", "HELENE_PASSCODE", "HELENE_PIN"];
  if (needed.some((name) => !env[name]?.trim())) return reply(503, { error: "setup" });

  let body;
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: "request" });
  }
  if (!matches(body?.key, env.HELENE_LINK_KEY)) return refuse("key");
  // Administrators sign in with the PIN, viewers with the family passcode.
  const admin = Boolean(body.pin);
  if (admin && !matches(body.pin, env.HELENE_PIN)) return refuse("pin");
  if (!admin && !matches(body.passcode, env.HELENE_PASSCODE)) return refuse("passcode");

  const ops = body.ops ?? [];
  if (!Array.isArray(ops) || ops.length > MAX_OPS) return reply(400, { error: "request" });
  if (!admin && ops.some((op) => !VIEWER_OPS.includes(op?.type))) return refuse("pin");

  try {
    const today = chicagoDate();
    return reply(200, ops.length ? await save(ops, today) : await load(today));
  } catch {
    return reply(502, { error: "unavailable" });
  }
}
