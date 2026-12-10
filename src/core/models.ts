/**
 * TripQuest: data models.
 *
 * Zod schemas and pure functions for trips, days, activities, routes, expenses, packing, and the
 * workspace. Everything loaded from storage or a backup is validated here before the app uses it.
 */

import { z } from "zod";

// --- Constants ---
export const currencies = [
  "ILS",
  "EUR",
  "USD",
  "GBP",
  "JPY",
  "THB",
  "CHF",
  "CAD",
  "AUD",
] as const;

export const categories = [
  "explore",
  "food",
  "stay",
  "transport",
  "other",
] as const;

export type Category = (typeof categories)[number];

export type Currency = (typeof currencies)[number];

export const categoryLabels: Record<Category, string> = {
  explore: "Explore",
  food: "Food & drink",
  stay: "Stay",
  transport: "Transport",
  other: "Other",
};

// --- Dates ---
/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function validDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

/** The date `days` days after `value`, in YYYY-MM-DD form. */
export function dateAfter(value: string, days: number): string {
  if (!validDate(value)) throw new Error("Invalid calendar date.");
  const date = new Date(value + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) /
      86400000,
  );
}

/** Every date from `start` to `end`, both included. */
export function tripDays(start: string, end: string): string[] {
  if (!validDate(start) || !validDate(end)) return [];
  const count =
    Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  return count >= 1 && count <= 60
    ? Array.from({ length: count }, (_, i) => dateAfter(start, i))
    : [];
}

// --- Schemas ---
const dateSchema = z.string().refine(validDate, "Choose a valid date.");

const text = (limit: number) => z.string().trim().min(1).max(limit);

const costSchema = z.number().finite().min(0).max(100000000);

export const destinationSchema = z.object({
  id: z.number().int().optional(),
  name: text(100),
  country: text(100),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  timezone: z
    .string()
    .max(100)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "Choose a valid destination timezone.")
    .optional(),
});

export type Destination = z.infer<typeof destinationSchema>;

export const placeSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  label: z.string().max(150).default(""),
});

export const activitySchema = z.object({
  id: text(100),
  date: dateSchema,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  title: text(100),
  category: z.enum(categories),
  cost: costSchema,
  notes: z.string().max(1000),
  completed: z.boolean().default(false),
  order: z.number().int().min(0).max(10000).default(0),
  place: placeSchema.optional(),
});

export type Activity = z.infer<typeof activitySchema>;

export const packingItemSchema = z.object({
  id: text(100),
  title: text(100),
  packed: z.boolean(),
});

export type PackingItem = z.infer<typeof packingItemSchema>;

export const stopSchema = z.object({
  id: text(100),
  destination: destinationSchema,
  start: dateSchema,
  end: dateSchema,
});

export type Stop = z.infer<typeof stopSchema>;

export const expenseSchema = z.object({
  id: text(100),
  title: text(100),
  date: dateSchema,
  category: z.enum(categories),
  amount: costSchema,
  paidBy: z.string().max(60).default(""),
});

export type Expense = z.infer<typeof expenseSchema>;

export const tripSchema = z
  .object({
    id: text(100),
    name: text(100),
    destination: destinationSchema,
    start: dateSchema,
    end: dateSchema,
    currency: z.enum(currencies),
    budget: costSchema,
    activities: z.array(activitySchema).max(1000),
    stops: z.array(stopSchema).max(20).default([]),
    expenses: z.array(expenseSchema).max(1000).default([]),
    coverPhoto: z.string().uuid().optional(),
    packing: z.array(packingItemSchema).max(200).default([]),
    cover: z
      .enum([
        "lisbon",
        "tokyo",
        "paris",
        "rome",
        "barcelona",
        "london",
        "bali",
        "alps",
      ])
      .optional(),
    travelers: z.number().int().min(1).max(50).default(1),
    notes: z.string().max(3000).default(""),
    archived: z.boolean().default(false),
    sample: z.boolean().default(false),
  })
  .superRefine((trip, ctx) => {
    if (!tripDays(trip.start, trip.end).length)
      ctx.addIssue({
        code: "custom",
        message: "Trips must last between 1 and 60 days.",
        path: ["end"],
      });
    if (trip.activities.some((a) => a.date < trip.start || a.date > trip.end))
      ctx.addIssue({
        code: "custom",
        message:
          "Move activities inside the trip dates before shortening the trip.",
        path: ["start"],
      });
    if (trip.expenses.some((a) => a.date < trip.start || a.date > trip.end))
      ctx.addIssue({
        code: "custom",
        message: "Expense dates must be inside the trip.",
      });
    const stops = [...trip.stops].sort((a, b) =>
      a.start.localeCompare(b.start),
    );
    if (
      stops.some(
        (stop, i) =>
          !tripDays(stop.start, stop.end).length ||
          stop.start < trip.start ||
          stop.end > trip.end ||
          (i > 0 && stops[i - 1]!.end >= stop.start),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Route stops must be inside the trip and must not overlap.",
      });
    if (
      trip.stops.some((stop) =>
        sameDestination(stop.destination, trip.destination),
      )
    )
      ctx.addIssue({
        code: "custom",
        message:
          "This is already the primary destination. Its days are assigned automatically.",
        path: ["stops"],
      });
    if (trip.stops.length && !primaryDays(trip).length)
      ctx.addIssue({
        code: "custom",
        message:
          "Keep at least one day for the primary destination. To replace it, use Edit trip.",
        path: ["stops"],
      });
    if (
      new Set(trip.stops.map((a) => a.id)).size !== trip.stops.length ||
      new Set(trip.expenses.map((a) => a.id)).size !== trip.expenses.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate identifiers." });
    if (
      new Set(trip.activities.map((a) => a.id)).size !==
        trip.activities.length ||
      new Set(trip.packing.map((a) => a.id)).size !== trip.packing.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate item identifiers." });
  });

export type Trip = z.infer<typeof tripSchema>;

// --- Trip helpers ---
/** Type guard that validates an unknown value against the trip schema. */
export function isTrip(value: unknown): value is Trip {
  return tripSchema.safeParse(value).success;
}

/** Sum of the costs, rounded to cents to avoid floating-point drift. */
export function spending(items: ReadonlyArray<Pick<Activity, "cost">>): number {
  return (
    Math.round(items.reduce((sum, a) => sum + Math.round(a.cost * 100), 0)) /
    100
  );
}

// --- Profile and workspace ---
export const profileSchema = z.object({
  name: z.string().trim().max(50).default("Traveler"),
  homeCurrency: z.enum(currencies).default("ILS"),
  theme: z.enum(["light", "dark", "system"]).default("system"),
});

export type Profile = z.infer<typeof profileSchema>;

export const workspaceSchema = z
  .object({
    version: z.literal(1),
    trips: z.array(tripSchema).max(200),
    profile: profileSchema,
  })
  .superRefine((data, ctx) => {
    if (new Set(data.trips.map((t) => t.id)).size !== data.trips.length)
      ctx.addIssue({ code: "custom", message: "Duplicate trip identifiers." });
  });

export type Workspace = z.infer<typeof workspaceSchema>;

export const defaultProfile: Profile = {
  name: "Traveler",
  homeCurrency: "ILS",
  theme: "system",
};

// --- Itinerary and budget rules ---
/**
 * Where `today` falls relative to the trip: "Starts in 3 days", "Day 2 of 4", or "Trip completed".
 */
export function tripStatus(
  trip: Pick<Trip, "start" | "end">,
  today: string,
): string {
  const untilStart = daysBetween(today, trip.start);
  if (untilStart > 1) return `Starts in ${untilStart} days`;
  if (untilStart === 1) return "Starts tomorrow";
  const total = daysBetween(trip.start, trip.end) + 1;
  const day = 1 - untilStart;
  return day <= total ? `Day ${day} of ${total}` : "Trip completed";
}

/** Plain-language label for a WMO weather code from Open-Meteo. */
export function weatherLabel(code: number): string {
  if (code === 0) return "Clear skies";
  if (code <= 3) return "Partly cloudy";
  if (code <= 48) return "Fog";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Rain showers";
  if (code <= 86) return "Snow showers";
  return "Thunderstorms";
}

/**
 * A full copy of a trip with new ids for the trip and every item in it, used by Duplicate and by
 * imports.
 */
export function cloneTrip(trip: Trip): Trip {
  return tripSchema.parse({
    ...structuredClone(trip),
    id: crypto.randomUUID(),
    name: trip.name.slice(0, 90) + " (copy)",
    sample: false,
    archived: false,
    activities: trip.activities.map((a) => ({ ...a, id: crypto.randomUUID() })),
    stops: trip.stops.map((s) => ({ ...s, id: crypto.randomUUID() })),
    expenses: trip.expenses.map((s) => ({ ...s, id: crypto.randomUUID() })),
    packing: trip.packing.map((p) => ({ ...p, id: crypto.randomUUID() })),
  });
}

/**
 * The city the traveler is in on `day`: a route stop that covers it, or the primary destination.
 */
export function destinationForDay(trip: Trip, day: string): Destination {
  return (
    trip.stops.find((s) => day >= s.start && day <= s.end)?.destination ??
    trip.destination
  );
}

/** The day's activities in their saved order (then by time). */
export function orderedActivities(trip: Trip, day: string): Activity[] {
  return trip.activities
    .filter((a) => a.date === day)
    .sort((a, b) => a.order - b.order || a.time.localeCompare(b.time));
}

/** Moves an activity to `index` on `day` and renumbers that day. Times are kept as they are. */
export function moveActivity(
  trip: Trip,
  id: string,
  day: string,
  index: number,
): Trip {
  if (!Number.isInteger(index))
    throw new Error("Choose a valid activity position.");
  if (!tripDays(trip.start, trip.end).includes(day))
    throw new Error("Choose a day inside this trip.");
  const next = structuredClone(trip);
  const a = next.activities.find((a) => a.id === id);
  if (!a) throw new Error("Activity not found.");
  a.date = day;
  const items = orderedActivities(next, day).filter((x) => x.id !== id);
  items.splice(Math.max(0, Math.min(index, items.length)), 0, a);
  items.forEach((item, i) => (item.order = i));
  return tripSchema.parse(next);
}

/** Total of the paid expenses. */
export function actualSpending(trip: Trip): number {
  return spending(trip.expenses.map((e) => ({ cost: e.amount })));
}

/**
 * True when two destinations are the same place: same id, coordinates within about 2 km, or the
 * same name and country.
 */
export function sameDestination(a: Destination, b: Destination): boolean {
  return (
    (a.id !== undefined && a.id === b.id) ||
    (Math.abs(a.latitude - b.latitude) < 0.02 &&
      Math.abs(a.longitude - b.longitude) < 0.02) ||
    (a.name.trim().toLowerCase() === b.name.trim().toLowerCase() &&
      a.country.trim().toLowerCase() === b.country.trim().toLowerCase())
  );
}

/** Days spent in the primary destination, that is, not covered by any route stop. */
export function primaryDays(
  trip: Pick<Trip, "start" | "end" | "stops">,
): string[] {
  return tripDays(trip.start, trip.end).filter(
    (day) => !trip.stops.some((s) => day >= s.start && day <= s.end),
  );
}

/**
 * Adds or updates an activity. An edit on the same day keeps its position. A new day puts it last.
 */
export function saveActivity(trip: Trip, activity: Activity): Trip {
  const previous = trip.activities.find((a) => a.id === activity.id);
  const next = structuredClone(trip);
  const sameDay = previous?.date === activity.date;
  next.activities = next.activities.filter((a) => a.id !== activity.id);
  const target = orderedActivities(next, activity.date);
  const index = sameDay
    ? orderedActivities(trip, activity.date).findIndex(
        (a) => a.id === activity.id,
      )
    : target.length;
  target.splice(Math.max(0, index), 0, structuredClone(activity));
  target.forEach((a, i) => {
    a.order = i;
  });
  next.activities = [
    ...next.activities.filter((a) => a.date !== activity.date),
    ...target,
  ];
  return tripSchema.parse(next);
}

/** True once the trip has activity costs or paid expenses, which locks its currency. */
export function hasRecordedAmounts(
  trip: Pick<Trip, "activities" | "expenses">,
): boolean {
  return trip.expenses.length > 0 || trip.activities.some((a) => a.cost > 0);
}

/** Throws if an edit would change the currency of a trip that already has amounts in it. */
export function checkTripEdit(previous: Trip, next: Trip): void {
  if (previous.currency !== next.currency && hasRecordedAmounts(previous))
    throw new Error(
      "Trip currency is locked while activity estimates or paid expenses exist. Keep the current currency or create a separate trip.",
    );
}
