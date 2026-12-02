/**
 * TripQuest: travel tool tests.
 *
 * Expenses, route stops, activity moves, and duplicated trips.
 */

import { test } from "vitest";
import assert from "node:assert/strict";
import {
  createSampleTrip,
  presetDestination,
} from "../src/core/destinations.ts";
import {
  tripSchema,
  destinationForDay,
  actualSpending,
  orderedActivities,
  moveActivity,
  cloneTrip,
  dateAfter,
} from "../src/core/models.ts";
import { calendarFor } from "../src/services/calendar.ts";

const fixture = () => createSampleTrip("2026-11-29");

test("route ranges choose the correct city and reject overlap or dates outside the trip", () => {
  const t = fixture();
  const start = dateAfter(t.start, 1);
  t.stops = [
    {
      id: "tokyo",
      destination: presetDestination("tokyo")!,
      start,
      end: t.end,
    },
  ];
  assert.equal(destinationForDay(t, t.start).name, t.destination.name);
  assert.equal(destinationForDay(t, start).name, "Tokyo");
  assert.equal(tripSchema.safeParse(t).success, true);
  assert.equal(
    tripSchema.safeParse({
      ...t,
      stops: [...t.stops, { ...t.stops[0]!, id: "overlap" }],
    }).success,
    false,
  );
  assert.equal(
    tripSchema.safeParse({
      ...t,
      stops: [{ ...t.stops[0]!, end: dateAfter(t.end, 1) }],
    }).success,
    false,
  );
});

test("paid expenses use decimal-safe totals independently of planned activity estimates", () => {
  const t = fixture();
  const before = t.activities.reduce((s, a) => s + a.cost, 0);
  t.expenses = [
    {
      id: "1",
      title: "One",
      date: t.start,
      category: "food",
      amount: 0.1,
      paidBy: "NM",
    },
    {
      id: "2",
      title: "Two",
      date: t.start,
      category: "food",
      amount: 0.2,
      paidBy: "",
    },
  ];
  assert.equal(actualSpending(t), 0.3);
  assert.equal(
    t.activities.reduce((s, a) => s + a.cost, 0),
    before,
  );
  assert.equal(
    tripSchema.safeParse({
      ...t,
      expenses: [{ ...t.expenses[0]!, date: dateAfter(t.start, -1) }],
    }).success,
    false,
  );
});

test("manual order and day moves preserve scheduled times and leave the original unchanged", () => {
  const t = fixture(),
    day = t.activities[0]!.date,
    items = orderedActivities(t, day);
  assert.ok(items.length > 1);
  const last = items.at(-1)!;
  const reordered = moveActivity(t, last.id, day, 0);
  assert.equal(orderedActivities(reordered, day)[0]!.id, last.id);
  assert.equal(orderedActivities(t, day)[0]!.id, items[0]!.id);
  const moved = moveActivity(reordered, last.id, dateAfter(day, 1), 1000);
  assert.equal(moved.activities.find((a) => a.id === last.id)!.time, last.time);
  assert.equal(
    moved.activities.find((a) => a.id === last.id)!.date,
    dateAfter(day, 1),
  );
  assert.throws(() => moveActivity(t, last.id, dateAfter(t.end, 1), 0));
  assert.throws(() => moveActivity(t, "unknown", day, 0));
});

test("duplicates receive fresh nested IDs for route stops and expenses", () => {
  const t = fixture();
  t.stops = [
    {
      id: "stop",
      destination: presetDestination("tokyo")!,
      start: dateAfter(t.start, 1),
      end: t.end,
    },
  ];
  t.expenses = [
    {
      id: "expense",
      title: "Lunch",
      date: t.start,
      category: "food",
      amount: 10,
      paidBy: "NM",
    },
  ];
  const copy = cloneTrip(t);
  assert.notEqual(copy.stops[0]!.id, t.stops[0]!.id);
  assert.notEqual(copy.expenses[0]!.id, t.expenses[0]!.id);
  assert.equal(copy.expenses[0]!.amount, 10);
});

test("calendar export respects the timezone for a multi-city stop", () => {
  const t = fixture(),
    a = t.activities[0]!;
  t.activities = [{ ...a, time: "12:00" }];
  t.activities = [{ ...a, time: "12:00", date: dateAfter(t.start, 1) }];
  t.stops = [
    {
      id: "tokyo",
      destination: presetDestination("tokyo")!,
      start: dateAfter(t.start, 1),
      end: t.end,
    },
  ];
  const output = calendarFor(t);
  assert.ok(
    output.includes(
      `DTSTART:${dateAfter(a.date, 1).replaceAll("-", "")}T030000Z`,
    ),
  );
  assert.ok(output.includes("LOCATION:Tokyo"));
});
