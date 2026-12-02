/**
 * TripQuest: calendar tests.
 *
 * Timezones, daylight-saving gaps, and .ics escaping and line folding.
 */

import { test } from "vitest";
import assert from "node:assert/strict";
import { createSampleTrip } from "../src/core/destinations.ts";
import { calendarFor, localTimeToUTC } from "../src/services/calendar.ts";

test("calendar conversion preserves destination wall time in UTC", () => {
  assert.equal(
    localTimeToUTC("2026-12-02", "10:00", "Asia/Tokyo").toISOString(),
    "2026-12-02T01:00:00.000Z",
  );
  assert.equal(
    localTimeToUTC("2026-07-01", "10:00", "Europe/Lisbon").toISOString(),
    "2026-07-01T09:00:00.000Z",
  );
});

test("nonexistent daylight-saving wall times fail explicitly", () => {
  assert.throws(
    () => localTimeToUTC("2026-03-08", "02:30", "America/New_York"),
    /daylight-saving/,
  );
});

test("calendar output escapes content and folds long UTF-8 lines", () => {
  const trip = createSampleTrip("2026-11-29");
  trip.activities[0]!.title = "Café, coffee; a very long title ".repeat(5);
  const result = calendarFor(trip, new Date("2026-11-29T10:00:00Z"));
  assert.ok(result.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(result.includes("Café\\, coffee\\;"));
  assert.ok(result.endsWith("END:VCALENDAR\r\n"));
  assert.ok(result.includes("DTSTAMP:20261129T100000Z"));
  for (const line of result.split("\r\n"))
    assert.ok(new TextEncoder().encode(line).length <= 75);
});
