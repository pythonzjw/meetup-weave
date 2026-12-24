import { schedule, split } from "../solver.js";

export const calculators = [
  {
    name: "compute_schedule_overlap",
    description: "Count availability for nine slots from anonymous guest masks. The best index is zero-based; unanimous means everyone can attend that slot.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["masks"],
      properties: {
        masks: {
          type: "array",
          description: "One integer per guest. Set bits 0–8 for available slots: noon, 3 PM, 6 PM on day one, then the same times on days two and three. 511 means all slots.",
          minItems: 6,
          maxItems: 30,
          items: { type: "integer", minimum: 0, maximum: 511 },
        },
      },
    },
    execute: ({ masks }) => schedule(masks.map(mask => ({ mask }))),
  },
  {
    name: "audit_budget_split",
    description: "Split a quoted cost, not a private cap, into integer cents per guest. Exactly remainder guests pay one extra cent each.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["headcount", "total_cents"],
      properties: {
        headcount: { type: "integer", minimum: 6, maximum: 30 },
        total_cents: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      },
    },
    execute: ({ total_cents, headcount }) => split(total_cents, headcount),
  },
];

export function registerActions(actions) {
  // Public only because these functions use caller inputs, never workbench state or sly_data.
  for (const calculator of calculators) {
    actions.register({ ...calculator, effect: "read", availability: "bridge", callerOrigins: ["*"] });
  }
}
