import { sample, times, selection, budget, dietary, schedule } from "./solver.js";

export const money = cents => "$" + (cents / 100).toFixed(2);
export const day = (start, offset, options = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(Date.parse(start) + offset * 86400000).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
export const slot = (start, index) => day(start, Math.floor(index / 3)) + " · " + times[index % 3];

export function fresh(index = 0) {
  return {
    event: sample(index),
    sly: { guest_contacts: [], personal_emails: [], budget_cap_cents: [30000, 25000, 13000][index] },
    status: "Draft",
  };
}

export function evaluate({ event, sly }) {
  const timing = schedule(event.guests);
  const meals = dietary(event);
  const costs = budget(event);
  const cap = sly.budget_cap_cents;
  const withinBudget = cap === null ? null : costs.totalCents <= cap;
  const menu = selection(event);
  const blockers = [];
  if (!timing.unanimous) blockers.push("Find a time everyone can attend.");
  if (!meals.ok) blockers.push("Cover all dietary needs and portions.");
  if (withinBudget === null) blockers.push("Set a private budget cap.");
  else if (!withinBudget) blockers.push("Resolve the budget overrun.");
  return { timing, meals, costs, withinBudget, menu, blockers };
}

export let current = fresh();
export const changes = new EventTarget();
export function replace(plan) {
  current = plan;
  changes.dispatchEvent(new Event("change"));
}

// Only anonymous constraints enter the snapshot. A restored draft needs a fresh cap.
const storageKey = "meetup-weave.plans.v1";
export function savedPlans() {
  const plans = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  if (!Array.isArray(plans)) throw new Error("Cannot read saved plans.");
  return plans;
}

export const writes = { save_draft_plan: "Save draft", lock_event_plan: "Lock plan" };
export function refusal(action) {
  if (current.status === "Locked") return "This snapshot is locked. Edit a copy instead.";
  if (action === "lock_event_plan") return evaluate(current).blockers.join(" ");
  return "";
}

// Bind a one-use approval to the reviewed object, never a later edit or another action.
let approved;
export async function review(items, ask) {
  approved = null;
  const [item] = items;
  if (items.length !== 1 || item.origin !== location.origin ||
      !Object.hasOwn(writes, item.action) || Object.keys(item.arguments).length) return false;
  const snapshot = current;
  const reason = refusal(item.action);
  if (reason) throw new Error(reason);
  if (!await ask(item, snapshot) || snapshot !== current) return false;
  approved = { action: item.action, snapshot };
  return true;
}

export function commit(action) {
  const ticket = approved;
  approved = null;
  if (ticket?.action !== action || ticket.snapshot !== current) return { ok: false, reason: "Approval required." };
  const reason = refusal(action);
  if (reason) return { ok: false, reason };
  const status = action === "lock_event_plan" ? "Locked" : "Saved draft";
  try {
    const plans = savedPlans();
    plans.unshift({ event: current.event, status, time: new Date().toISOString() });
    localStorage.setItem(storageKey, JSON.stringify(plans));
  } catch {
    return { ok: false, reason: "Browser storage unavailable. Nothing saved." };
  }
  replace({ ...current, status });
  return { ok: true, status, destination: "This browser only" };
}

export function privateMessage(text, sly, key) {
  const value = text.toLowerCase().normalize("NFKC");
  if (value.includes("@") || (key && value.includes(key.toLowerCase()))) return true;
  const words = value.split(/[^\p{L}\p{N}]+/u);
  if (sly.guest_contacts.some(name => {
    if (!name) return false;
    const contact = name.toLowerCase().normalize("NFKC");
    // A guest labelled "Al" shouldn't block "meal" or "all checks".
    return /^[a-z]+$/.test(contact) ? words.includes(contact) : value.includes(contact);
  })) return true;
  return sly.budget_cap_cents !== null && (value.replaceAll(",", "").match(/\d+(?:\.\d+)?/g) || [])
    .some(number => Math.round(Number(number) * 100) === sly.budget_cap_cents || Number(number) === sly.budget_cap_cents);
}
