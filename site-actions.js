import { current, commit, slot, writes } from "./plan.js";
import { peers } from "./peers.js";
import { budget, cheapestFit, dietary, selection, schedule } from "./solver.js";

const inputSchema = { type: "object", properties: {}, additionalProperties: false };

export function registerActions(actions) {
  const read = (name, description, execute, reads = []) =>
    actions.register({ name, description, inputSchema, execute, effect: "read", slyData: { reads } });

  // Each result is a projection, never a serialization of event or private context.
  read("inspect_event_brief", "Read the workbench headcount, candidate dates, portions, menu and local status.", () => ({
    headcount: current.event.guests.length, startDate: current.event.date, candidateDays: 3,
    menu: selection(current.event).name, portions: current.event.portions, status: current.status,
  }));
  read("compute_schedule_overlap", "Count attendees by local time slot. Report the earliest best match and whether it covers everyone.", () => {
    const timing = schedule(current.event.guests);
    const slots = timing.counts.map((count, i) => ({ time: slot(current.event.date, i), count }));
    return { headcount: current.event.guests.length, slots, best: slots[timing.best].count ? slots[timing.best] : null,
      unanimous: timing.unanimous };
  });
  read("check_dietary_plan", "Check portions and dietary coverage; no individual guest records.", () => {
    const meals = dietary(current.event);
    const menu = selection(current.event);
    return { ...meals, headcount: current.event.guests.length, menu: menu.name, labels: menu.diets,
      portions: current.event.portions, cheapestFit: cheapestFit(current.event) };
  });
  read("audit_budget_split", "Read quoted USD costs in cents. Remainder guests pay one extra cent. Only the cap comparison is visible.", (_, { slyData }) => {
    const costs = budget(current.event);
    const cap = slyData.budget_cap_cents;
    return { ...costs, headcount: current.event.guests.length, extraCents: current.event.extraCents,
      withinBudget: cap == null ? null : costs.totalCents <= cap };
  }, ["budget_cap_cents"]);
  read("list_peer_directory", "List published partners and their exact public request strings. No network access.", () => ({ peers }));
  for (const [name, label] of Object.entries(writes)) {
    actions.register({ name, inputSchema, effect: "irreversible",
      description: label + " in this browser only, after explicit confirmation. Never sends invitations or places orders.",
      execute: () => commit(name) });
  }
}
