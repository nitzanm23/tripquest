/**
 * TripQuest: destinations.
 *
 * The curated destinations with their cover photos, and the sample Lisbon trip a new workspace
 * starts with.
 */

import { dateAfter, tripSchema, type Destination, type Trip } from "./models";

// --- Curated destinations ---
/** The eight preset destinations, each with its cover photo and credit. */
export const destinations = [
  {
    key: "lisbon",
    label: "Lisbon",
    country: "Portugal",
    latitude: 38.7223,
    longitude: -9.1393,
    timezone: "Europe/Lisbon",
    tag: "Hills, tiles & golden light",
    credit: "Lisbon, Portugal",
  },
  {
    key: "tokyo",
    label: "Tokyo",
    country: "Japan",
    latitude: 35.6762,
    longitude: 139.6503,
    timezone: "Asia/Tokyo",
    tag: "A thousand little discoveries",
    credit: "Tokyo, Japan",
  },
  {
    key: "paris",
    label: "Paris",
    country: "France",
    latitude: 48.8566,
    longitude: 2.3522,
    timezone: "Europe/Paris",
    tag: "Slow mornings, grand ideas",
    credit: "Paris, France",
  },
  {
    key: "rome",
    label: "Rome",
    country: "Italy",
    latitude: 41.9028,
    longitude: 12.4964,
    timezone: "Europe/Rome",
    tag: "Every street has a story",
    credit: "Rome, Italy",
  },
  {
    key: "barcelona",
    label: "Barcelona",
    country: "Spain",
    latitude: 41.3874,
    longitude: 2.1686,
    timezone: "Europe/Madrid",
    tag: "Art, sunshine & sea air",
    credit: "Barcelona, Spain",
  },
  {
    key: "london",
    label: "London",
    country: "United Kingdom",
    latitude: 51.5072,
    longitude: -0.1276,
    timezone: "Europe/London",
    tag: "Old favorites, new corners",
    credit: "London, United Kingdom",
  },
  {
    key: "bali",
    label: "Ubud",
    country: "Indonesia",
    latitude: -8.5069,
    longitude: 115.2625,
    timezone: "Asia/Makassar",
    tag: "A change of scenery",
    credit: "Bali, Indonesia · Regional inspiration",
  },
  {
    key: "alps",
    label: "Interlaken",
    country: "Switzerland",
    latitude: 46.6863,
    longitude: 7.8632,
    timezone: "Europe/Zurich",
    tag: "Take the scenic route",
    credit: "Mountain landscape · Travel inspiration",
  },
] as const;

export type CoverKey = (typeof destinations)[number]["key"];

// --- Covers and presets ---
/**
 * The cover for a trip: its chosen preset, else the preset with the same city name, else the Alps.
 */
export function coverFor(trip: Pick<Trip, "destination" | "cover">) {
  return (
    destinations.find((d) => d.key === trip.cover) ??
    destinations.find(
      (d) => d.label.toLowerCase() === trip.destination.name.toLowerCase(),
    ) ??
    destinations[7]
  );
}

/** A preset destination by key, as a full destination record. */
export function presetDestination(key: string): Destination | undefined {
  const d = destinations.find((d) => d.key === key);
  return d
    ? {
        name: d.label,
        country: d.country,
        latitude: d.latitude,
        longitude: d.longitude,
        timezone: d.timezone,
      }
    : undefined;
}

// --- Sample trip ---
/** The Lisbon sample trip a new guest workspace starts with, starting three days after `today`. */
export function createSampleTrip(today: string): Trip {
  const start = dateAfter(today, 3);
  return tripSchema.parse({
    id: "sample-lisbon",
    name: "A little Lisbon escape",
    destination: {
      name: "Lisbon",
      country: "Portugal",
      latitude: 38.7223,
      longitude: -9.1393,
      timezone: "Europe/Lisbon",
    },
    start,
    end: dateAfter(start, 3),
    currency: "EUR",
    budget: 650,
    travelers: 2,
    sample: true,
    cover: "lisbon",
    packing: [
      "Passport & travel documents",
      "Comfortable walking shoes",
      "Phone charger & adapter",
      "A light jacket",
    ].map((title, i) => ({ id: `packing-${i}`, title, packed: false })),
    activities: [
      {
        id: "coffee",
        date: start,
        time: "09:00",
        title: "Coffee & a pastel de nata",
        category: "food",
        cost: 12,
        notes: "A slow start at a neighborhood café.",
      },
      {
        id: "alfama",
        date: start,
        time: "10:30",
        title: "Get lost in Alfama",
        category: "explore",
        cost: 0,
        notes: "Winding streets, tiled walls, and a few happy detours.",
      },
      {
        id: "lunch",
        date: start,
        time: "13:00",
        title: "Lunch at Time Out Market",
        category: "food",
        cost: 28,
        notes: "Find something local. Save room for dessert.",
      },
      {
        id: "sunset",
        date: start,
        time: "17:00",
        title: "Golden hour at the miradouro",
        category: "explore",
        cost: 0,
        notes: "Bring your camera to Miradouro da Senhora do Monte.",
      },
    ],
  });
}
