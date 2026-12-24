// Pure calculations shared by the workbench, local agents and public bridge.
export const times = ["12:00 PM", "3:00 PM", "6:00 PM"];
export const menus = [
  { id: "harvest", name: "Harvest bowls", priceCents: 1500, diets: ["vegan", "gluten-free", "nut-free"] },
  { id: "tacos", name: "Black bean tacos", priceCents: 1100, diets: ["vegan", "gluten-free", "nut-free"] },
  { id: "wraps", name: "Falafel wraps", priceCents: 1250, diets: ["vegan", "nut-free"] },
  { id: "pesto", name: "Walnut pesto pasta", priceCents: 1400, diets: [] },
];

function checkSize(n) {
  if (!Number.isInteger(n) || n < 6 || n > 30) throw new RangeError("Choose 6–30 guests.");
}

export function schedule(guests) {
  checkSize(guests.length);
  const counts = Array(9).fill(0);
  for (const { mask } of guests) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 511) throw new RangeError("Invalid availability.");
    for (let slot = 0; slot < counts.length; slot++) counts[slot] += (mask >> slot) & 1;
  }
  // Day-major slots: ties go to the earliest time, including an all-zero grid.
  const best = counts.indexOf(Math.max(...counts));
  return { counts, best, unanimous: counts[best] === guests.length };
}

export function selection({ menu, portions }) {
  const item = menus.find(item => item.id === menu);
  if (!item) throw new RangeError("Unknown menu.");
  if (!Number.isSafeInteger(portions) || portions < 0) throw new RangeError("Invalid portion count.");
  return item;
}

export function dietary(event) {
  const { guests, portions } = event;
  checkSize(guests.length);
  const item = selection(event);
  const unsupported = new Set();
  let restricted = 0;
  let incompatible = 0;
  for (const { diets } of guests) {
    if (diets.length) restricted++;
    const conflicts = diets.filter(diet => !item.diets.includes(diet));
    if (conflicts.length) incompatible++;
    for (const diet of conflicts) unsupported.add(diet);
  }
  // Each guest needs one portion, even when multiple restrictions apply.
  const covered = Math.min(portions, guests.length - incompatible);
  const missing = Math.max(0, guests.length - portions);
  return { covered, ok: covered === guests.length, restricted, incompatible, missing, unsupported: [...unsupported] };
}

export function split(totalCents, headcount) {
  checkSize(headcount);
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) throw new RangeError("Invalid total in cents.");
  // Exactly 'remainder' guests pay one cent more than the base share.
  return { totalCents, perHeadCents: Math.floor(totalCents / headcount), remainder: totalCents % headcount };
}

export function budget(event) {
  const { guests, portions, extraCents } = event;
  if (!Number.isSafeInteger(extraCents) || extraCents < 0) throw new RangeError("Invalid fixed cost.");
  const foodCents = selection(event).priceCents * portions;
  return { foodCents, ...split(foodCents + extraCents, guests.length) };
}

// Recommendations depend on needs and prices, never on the organizer's reserve.
export function cheapestFit(event) {
  const portions = event.guests.length;
  const candidates = menus.map(item => ({ ...event, portions, menu:item.id }))
    .filter(option => dietary(option).ok);
  if (!candidates.length) return null;
  const best = candidates.sort((a,b) => budget(a).totalCents - budget(b).totalCents)[0];
  return { menu:selection(best).name, portions, totalCents:budget(best).totalCents };
}

// One mask per guest. From the least significant bit: day 1 noon, 3 pm, 6 pm, then days 2 and 3.
const examples = [
  {
    title: "Community Dinner", date: "2027-01-16", menu: "harvest", portions: 12, extraCents: 3600,
    masks: [
      0b110_101_110, 0b110_110_111, 0b111_111_110, 0b100_110_111,
      0b110_101_111, 0b100_101_100, 0b001_101_100, 0b101_010_101,
      0b100_101_110, 0b110_111_110, 0b110_011_111, 0b100_111_100,
    ],
    needs: [["vegan"], ["gluten-free"], ["vegan", "nut-free"], ["vegan"], ["gluten-free"]],
  },
  {
    title: "Hackathon Lunch", date: "2027-01-23", menu: "wraps", portions: 16, extraCents: 4200,
    masks: [
      0b001_111_111, 0b100_010_011, 0b000_010_011, 0b010_011_011,
      0b101_011_011, 0b000_001_011, 0b000_111_111, 0b000_001_011,
      0b010_101_011, 0b100_000_111, 0b110_011_111, 0b001_110_111,
      0b000_000_111, 0b000_101_111, 0b000_101_101, 0b000_111_011,
      0b110_011_001, 0b100_011_011,
    ],
    needs: [["nut-free"], ["vegan"], ["gluten-free", "vegan"], ["gluten-free"], ["vegan"], ["nut-free"]],
  },
  {
    title: "Study Group", date: "2027-01-30", menu: "tacos", portions: 8, extraCents: 1500,
    masks: [
      0b000_100_010, 0b101_110_110, 0b000_110_111, 0b011_001_011,
      0b001_110_111, 0b000_110_101, 0b011_101_010, 0b111_011_110,
    ],
    needs: [["nut-free", "gluten-free"], ["vegan"]],
  },
];

export function sample(index = 0) {
  const { masks, needs, ...event } = examples[index];
  event.guests = masks.map((mask, i) => ({ mask, diets: needs[i]?.slice() ?? [] }));
  return event;
}
