/**
 * TripQuest: calendar export.
 *
 * Builds an .ics file of the itinerary in each day's destination timezone, and rejects times that
 * fall in a daylight-saving gap.
 */

import { destinationForDay, type Trip } from "../core/models";

// --- iCalendar helpers ---
/** Escapes text for an .ics field (backslash, semicolon, comma, new line). */
function icsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/** A date in the iCalendar UTC form, such as 20261203T090000Z. */
function stamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

// --- Timezones ---
/**
 * Converts a local date and time in an IANA timezone to UTC. Throws if the time does not exist on
 * that day (a daylight-saving gap).
 */
export function localTimeToUTC(
  date: string,
  time: string,
  timezone: string,
): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const target = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  let guess = target;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(guess)).map((p) => [p.type, p.value]),
    );
    const actual = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    );
    const delta = target - actual;
    if (delta === 0) return new Date(guess);
    guess += delta;
  }
  throw new Error(
    "An activity falls in a daylight-saving time gap. Adjust its time before exporting.",
  );
}

// --- Export ---
/** The trip's activities as an .ics calendar, each in its day's destination timezone. */
export function calendarFor(trip: Trip, now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NM Dev//TripQuest//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${icsText(trip.name)}`,
  ];
  for (const a of trip.activities) {
    const destination = destinationForDay(trip, a.date);
    const start = destination.timezone
      ? stamp(localTimeToUTC(a.date, a.time, destination.timezone))
      : `${a.date.replaceAll("-", "")}T${a.time.replace(":", "")}00`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(trip.id)}.${encodeURIComponent(a.id)}@tripquest`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${start}`,
      `SUMMARY:${icsText(a.title)}`,
      `DESCRIPTION:${icsText(a.notes)}`,
      `LOCATION:${icsText((a.place?.label ? a.place.label + ", " : "") + destination.name + ", " + destination.country)}`,
      ...(a.place ? [`GEO:${a.place.latitude};${a.place.longitude}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return (
    lines
      .map((line) => {
        const folded: string[] = [];
        let chunk = "",
          bytes = 0;
        for (const char of Array.from(line)) {
          const size = new TextEncoder().encode(char).length;
          if (bytes + size > 73) {
            folded.push(chunk);
            chunk = " " + char;
            bytes = 1 + size;
          } else {
            chunk += char;
            bytes += size;
          }
        }
        folded.push(chunk);
        return folded.join("\r\n");
      })
      .join("\r\n") + "\r\n"
  );
}
