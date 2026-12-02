/**
 * TripQuest: domain tests.
 *
 * Dates, budgets, schema defaults and limits, and duplicate ids.
 */

import { test } from "vitest";
import assert from "node:assert/strict";
import {
  dateAfter,
  tripDays,
  spending,
  tripSchema,
  activitySchema,
  cloneTrip,
  workspaceSchema,
  profileSchema,
  daysBetween,
  tripStatus,
} from "../src/core/models.ts";
import { createSampleTrip, coverFor } from "../src/core/destinations.ts";

const sample = () => createSampleTrip("2026-11-29");

test("calendar arithmetic crosses leap days and year boundaries", () => {
  assert.equal(dateAfter("2028-02-28", 1), "2028-02-29");
  assert.deepEqual(tripDays("2026-12-31", "2027-01-02"), [
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
});

test("ranges reject reversed dates, invalid days and more than 60 days", () => {
  for (const [start, end] of [
    ["2026-12-05", "2026-12-01"],
    ["2026-02-30", "2026-03-01"],
    ["2026-01-01", "2026-12-31"],
    ["invalid", "invalid"],
  ])
    assert.deepEqual(tripDays(start!, end!), []);
  assert.equal(tripDays("2026-01-01", "2026-03-01").length, 60);
});

test("budgets sum integer minor units without floating-point drift", () => {
  assert.equal(spending([{ cost: 0.1 }, { cost: 0.2 }]), 0.3);
  assert.equal(spending([]), 0);
});

test("trip schema supplies defaults for optional input fields", () => {
  const data = sample();
  const input = {
    ...data,
    packing: undefined,
    travelers: undefined,
    notes: undefined,
    archived: undefined,
  };
  const parsed = tripSchema.parse(input);
  assert.deepEqual(parsed.packing, []);
  assert.equal(parsed.travelers, 1);
  assert.equal(parsed.archived, false);
});

test("trip schema rejects shortening dates past an activity", () => {
  const data = sample();
  assert.equal(
    tripSchema.safeParse({ ...data, start: "2026-12-03" }).success,
    false,
  );
});

test("trip schema rejects malformed data and coordinates", () => {
  for (const bad of [
    null,
    {},
    { ...sample(), budget: -1 },
    { ...sample(), activities: [null] },
    { ...sample(), currency: "INVALID" },
    { ...sample(), destination: { ...sample().destination, latitude: 91 } },
  ])
    assert.equal(tripSchema.safeParse(bad).success, false);
});

test("activity schema rejects invalid time, negative cost and unknown categories", () => {
  const a = sample().activities[0]!;
  for (const bad of [
    { ...a, time: "25:99" },
    { ...a, cost: -1 },
    { ...a, category: "script" },
    { ...a, title: "   " },
  ])
    assert.equal(activitySchema.safeParse(bad).success, false);
});

test("schema strips unrecognized properties from imported data", () => {
  const parsed = tripSchema.parse({
    ...sample(),
    unexpected: "ignored",
    destination: { ...sample().destination, script: "ignored" },
  });
  assert.equal("unexpected" in parsed, false);
  assert.equal("script" in parsed.destination, false);
});

test("duplicate IDs are rejected in activities and workspace", () => {
  const trip = sample();
  assert.equal(
    tripSchema.safeParse({
      ...trip,
      activities: [trip.activities[0], trip.activities[0]],
    }).success,
    false,
  );
  assert.equal(
    workspaceSchema.safeParse({ version: 1, trips: [trip, trip], profile: {} })
      .success,
    false,
  );
});

test("duplicating a trip remaps every identity and preserves original data", () => {
  const a = sample(),
    b = cloneTrip(a);
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.activities[0]!.id, b.activities[0]!.id);
  assert.notEqual(a.packing[0]!.id, b.packing[0]!.id);
  b.activities[0]!.title = "Changed";
  assert.notEqual(a.activities[0]!.title, "Changed");
  assert.equal(b.sample, false);
});

test("profile validation limits preferences to supported values", () => {
  assert.equal(
    profileSchema.safeParse({ theme: "dark", homeCurrency: "ILS", name: "NM" })
      .success,
    true,
  );
  assert.equal(profileSchema.safeParse({ theme: "unknown" }).success, false);
});

test("unknown destinations receive explicitly generic cover inspiration", () => {
  const trip = sample();
  trip.cover = undefined;
  trip.destination.name = "An unknown city";
  assert.equal(coverFor(trip).key, "alps");
});

test("trip status counts down, then counts the days of the trip", () => {
  const trip = { start: "2026-12-03", end: "2026-12-06" };
  assert.equal(tripStatus(trip, "2026-11-30"), "Starts in 3 days");
  assert.equal(tripStatus(trip, "2026-12-02"), "Starts tomorrow");
  assert.equal(tripStatus(trip, "2026-12-03"), "Day 1 of 4");
  assert.equal(tripStatus(trip, "2026-12-06"), "Day 4 of 4");
  assert.equal(tripStatus(trip, "2026-12-07"), "Trip completed");
  // Daylight-saving changes do not shift the count
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
});
