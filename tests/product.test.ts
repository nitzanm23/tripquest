/**
 * TripQuest: product rule tests.
 *
 * Multi-city routes, currency locks, activity order, imports, invalid saved data, and resets.
 */

import { test } from "vitest";
import assert from "node:assert/strict";
import {
  createSampleTrip,
  presetDestination,
} from "../src/core/destinations.ts";
import {
  tripSchema,
  workspaceSchema,
  defaultProfile,
  cloneTrip,
  dateAfter,
  primaryDays,
  saveActivity,
  orderedActivities,
  moveActivity,
  checkTripEdit,
  destinationSchema,
  type Stop,
} from "../src/core/models.ts";
import {
  parseBackup,
  loadWorkspace,
  STORAGE_KEY,
} from "../src/services/storage.ts";
import { calendarFor } from "../src/services/calendar.ts";

const sample = () => createSampleTrip("2026-11-30");

function stop(
  t: ReturnType<typeof sample>,
  start: number,
  end: number,
  city = "tokyo",
  id = crypto.randomUUID(),
): Stop {
  return {
    id,
    destination: presetDestination(city)!,
    start: dateAfter(t.start, start),
    end: dateAfter(t.start, end),
  };
}

function rejects(t: ReturnType<typeof sample>, message: RegExp) {
  const result = tripSchema.safeParse(t);
  assert.equal(result.success, false);
  if (!result.success)
    assert.match(result.error.issues.map((x) => x.message).join(" "), message);
}

test("an added destination cannot replace every day of the primary destination", () => {
  const t = sample();
  t.stops = [stop(t, 0, 3)];
  rejects(t, /at least one day/);
});

test("multiple nonoverlapping destinations cannot collectively consume every primary day", () => {
  const t = sample();
  t.stops = [stop(t, 0, 1), stop(t, 2, 3, "paris")];
  rejects(t, /at least one day/);
});

test("duplicating the primary city by identity or normalized name is rejected", () => {
  const t = sample();
  t.stops = [stop(t, 1, 2, "lisbon")];
  rejects(t, /already the primary/);
  t.stops = [
    {
      ...t.stops[0]!,
      destination: { ...t.destination, name: " LISBON ", latitude: 39 },
    },
  ];
  rejects(t, /already the primary/);
});

test("destination ranges reject duplicate dates, touching inclusive endpoints, backwards ranges and outside dates", () => {
  const t = sample();
  for (const stops of [
    [stop(t, 1, 2), stop(t, 1, 2, "paris")],
    [stop(t, 1, 2), stop(t, 2, 3, "paris")],
    [stop(t, 2, 1)],
    [stop(t, -1, 1)],
    [stop(t, 2, 4)],
  ])
    rejects({ ...t, stops }, /inside the trip|overlap/);
});

test("gaps and separate return visits are valid and preserve primary-city days", () => {
  const t = sample();
  t.stops = [stop(t, 1, 1), stop(t, 3, 3)];
  assert.equal(tripSchema.safeParse(t).success, true);
  assert.deepEqual(primaryDays(t), [t.start, dateAfter(t.start, 2)]);
});

test("single-day trips have one primary city while separate alternative trips may overlap", () => {
  const t = sample();
  t.end = t.start;
  t.stops = [stop(t, 0, 0)];
  rejects(t, /at least one day/);
  const original = sample(),
    copy = cloneTrip(original);
  assert.equal(
    workspaceSchema.safeParse({
      version: 1,
      profile: defaultProfile,
      trips: [original, copy],
    }).success,
    true,
  );
});

test("shortening a trip cannot strand an additional destination or paid expense outside its dates", () => {
  const t = sample();
  t.stops = [stop(t, 2, 3)];
  rejects({ ...t, end: dateAfter(t.start, 1) }, /inside the trip/);
  t.stops = [];
  t.expenses = [
    {
      id: "paid",
      title: "Hotel",
      date: t.end,
      category: "stay",
      amount: 100,
      paidBy: "",
    },
  ];
  rejects({ ...t, end: dateAfter(t.start, 1) }, /Expense dates/);
});

test("new activities append after the current manual order even if order indexes have gaps", () => {
  const t = sample();
  t.activities.forEach((a, i) => {
    a.order = i * 10;
  });
  const activity = {
    ...t.activities[0]!,
    id: "new-activity",
    order: 99,
    time: "06:00",
  };
  const before = structuredClone(activity),
    next = saveActivity(t, activity);
  assert.equal(orderedActivities(next, t.start).at(-1)!.id, activity.id);
  assert.deepEqual(activity, before);
  assert.equal(t.activities.length, 4);
});

test("editing an activity to another day appends it without changing its scheduled time", () => {
  const t = sample();
  const existing = t.activities[0]!;
  t.activities.push({
    ...t.activities[1]!,
    id: "already-there",
    date: dateAfter(t.start, 1),
    order: 70,
  });
  const next = saveActivity(t, { ...existing, date: dateAfter(t.start, 1) });
  assert.deepEqual(
    orderedActivities(next, dateAfter(t.start, 1)).map((a) => a.id),
    ["already-there", existing.id],
  );
  assert.equal(
    next.activities.find((a) => a.id === existing.id)!.time,
    existing.time,
  );
  assert.equal(t.activities.find((a) => a.id === existing.id)!.date, t.start);
});

test("editing an activity on the same day preserves its manual position", () => {
  const t = sample(),
    a = t.activities[2]!;
  const next = saveActivity(t, { ...a, title: "Edited title", time: "05:00" });
  assert.equal(orderedActivities(next, t.start)[2]!.id, a.id);
});

test("invalid positions and out-of-trip activity edits are rejected without mutating the source", () => {
  const t = sample(),
    before = structuredClone(t),
    a = t.activities[0]!;
  assert.throws(() => moveActivity(t, a.id, t.start, NaN), /position/);
  assert.throws(() => saveActivity(t, { ...a, date: dateAfter(t.end, 1) }));
  assert.deepEqual(t, before);
});

test("currency edits are blocked when estimates or paid expenses exist, but allowed before money is recorded", () => {
  const t = sample();
  assert.throws(() => checkTripEdit(t, { ...t, currency: "USD" }), /locked/);
  t.activities.forEach((a) => {
    a.cost = 0;
  });
  assert.doesNotThrow(() => checkTripEdit(t, { ...t, currency: "USD" }));
  t.expenses = [
    {
      id: "paid",
      title: "Free ticket",
      date: t.start,
      category: "explore",
      amount: 0,
      paidBy: "",
    },
  ];
  assert.throws(() => checkTripEdit(t, { ...t, currency: "USD" }), /locked/);
  assert.doesNotThrow(() => checkTripEdit(t, { ...t, name: "Renamed" }));
});

test("invalid destination timezones are rejected at the data boundary", () => {
  assert.equal(
    destinationSchema.safeParse({
      ...sample().destination,
      timezone: "Invalid/Zone",
    }).success,
    false,
  );
});

test("calendar event identities remain unique across trips with the same activity IDs", () => {
  const t = sample(),
    other = { ...structuredClone(t), id: "other-trip" };
  assert.notEqual(
    calendarFor(t).match(/UID:(.+)/)?.[1],
    calendarFor(other).match(/UID:(.+)/)?.[1],
  );
});

test("invalid stored routes and imported routes are rejected without changing saved bytes", () => {
  const t = sample();
  t.stops = [stop(t, 0, 3)];
  const raw = JSON.stringify({
    version: 1,
    profile: defaultProfile,
    trips: [t],
  });
  let writes = 0;
  const storage = {
    getItem: (key: string) => (key === STORAGE_KEY ? raw : null),
    setItem: () => {
      writes++;
    },
    removeItem: () => {
      writes++;
    },
  };
  assert.equal(loadWorkspace(storage, sample()).blocked, true);
  assert.throws(() => parseBackup(raw));
  assert.equal(storage.getItem(STORAGE_KEY), raw);
  assert.equal(writes, 0);
});

test("calendar locations include exact saved coordinates and escape personal place labels", () => {
  const t = sample();
  t.activities = [
    {
      ...t.activities[0]!,
      place: { latitude: 38.7, longitude: -9.1, label: "My café; upstairs" },
    },
  ];
  const out = calendarFor(t);
  assert.ok(out.includes("GEO:38.7;-9.1"));
  assert.ok(out.includes("LOCATION:My café\\; upstairs\\, Lisbon"));
});
