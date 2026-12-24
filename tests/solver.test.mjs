import test from "node:test";
import assert from "node:assert/strict";
import { sample, schedule, dietary, budget, split, cheapestFit } from "../solver.js";

test("Community Dinner has one unanimous evening and an exact $18 split", () => {
  const event = sample();
  assert.deepEqual(schedule(event.guests), {
    counts: [5, 8, 12, 9, 7, 10, 3, 6, 11], best: 2, unanimous: true,
  });
  assert.equal(dietary(event).restricted, 5);
  assert.equal(dietary(event).covered, 12);
  assert.deepEqual(budget(event), { foodCents: 18000, totalCents: 21600, perHeadCents: 1800, remainder: 0 });
});

test("Study Group updates from partial overlap, breaking ties by the earliest slot", () => {
  const { guests } = sample(2);
  assert.equal(schedule(guests).unanimous, false);
  assert.equal(schedule(guests).best, 1);
  guests[5].mask |= 2;
  assert.equal(schedule(guests).unanimous, true);
  for (const guest of guests) guest.mask |= 1;
  assert.equal(schedule(guests).best, 0);
  assert.equal(schedule(sample(2).guests).unanimous, false);
});

test("Adding portions cannot fix an incompatible menu, nor vice versa", () => {
  const event = sample(1);
  assert.deepEqual(dietary(event), {
    covered: 16, ok: false, restricted: 6, incompatible: 2, missing: 2, unsupported: ["gluten-free"],
  });
  assert.equal(dietary({ ...event, portions: 18 }).ok, false);
  assert.equal(dietary({ ...event, menu: "tacos" }).ok, false);
  assert.equal(dietary({ ...event, menu: "tacos", portions: 18 }).ok, true);
  assert.equal(dietary({ ...event, menu: "pesto" }).incompatible, 6);
  assert.deepEqual(cheapestFit(event), { menu:"Black bean tacos", portions:18, totalCents:24000 });
});

test("Split conserves cents and malformed calculator inputs are rejected", () => {
  assert.deepEqual(split(1000, 6), { totalCents: 1000, perHeadCents: 166, remainder: 4 });
  assert.throws(() => split(0, 5), RangeError);
  assert.throws(() => split(1.5, 30), RangeError);
  assert.throws(() => schedule(Array(6).fill({ mask: 512 })), RangeError);
  assert.throws(() => budget({ ...sample(), extraCents: -1 }), RangeError);
});
