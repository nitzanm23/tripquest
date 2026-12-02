/**
 * TripQuest: live data.
 *
 * Destination search and forecasts from Open-Meteo and exchange rates from Frankfurter, with
 * timeouts, cancellation, response validation, and a dated saved copy for offline use.
 */

import { z } from "zod";
import { destinationSchema, validDate, type Destination } from "../core/models";
import { rateCacheKey, weatherCacheKey } from "../core/storage-keys";

// --- Requests ---
/**
 * Responses fetched during this visit, reused until they expire so a repeated request is not sent
 * again.
 */
const memory = new Map<
  string,
  { until: number; data: unknown; fetchedAt: string }
>();

/**
 * Fetches JSON with a 12-second timeout, an optional cancel signal, and readable errors for network
 * and HTTP failures.
 */
export async function getJSON(
  url: string,
  signal?: AbortSignal,
  force = false,
): Promise<unknown> {
  if (signal?.aborted) throw signal.reason;
  const old = memory.get(url);
  if (!force && old && old.until > Date.now()) return old.data;
  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(
    () =>
      controller.abort(new DOMException("Request timed out", "TimeoutError")),
    12000,
  );
  try {
    let response: Response;
    try {
      response = await fetch(url, { signal: controller.signal });
    } catch (error) {
      // fetch() rejects with a bare TypeError ("Failed to fetch") when the network is down
      if (error instanceof TypeError && !controller.signal.aborted)
        throw new Error(
          "The service could not be reached. Check your connection and try again.",
          { cause: error },
        );
      throw error;
    }
    if (!response.ok)
      throw new Error(
        response.status === 429
          ? "The service is busy. Please wait a moment and retry."
          : "The data service is unavailable. Please try again.",
      );
    const data: unknown = await response.json();
    if (memory.size > 80) memory.delete(memory.keys().next().value ?? "");
    memory.set(url, {
      data,
      until: Date.now() + 600000,
      fetchedAt: new Date().toISOString(),
    });
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

// --- Destination search ---
/** Cities matching `query` from the Open-Meteo geocoding API, validated as destinations. */
export async function searchCities(
  query: string,
  signal: AbortSignal,
): Promise<Destination[]> {
  const data = z.object({ results: z.array(z.unknown()).optional() }).parse(
    await getJSON(
      "https://geocoding-api.open-meteo.com/v1/search?" +
        new URLSearchParams({
          name: query,
          count: "7",
          language: "en",
          format: "json",
        }),
      signal,
    ),
  );
  return (data.results ?? []).flatMap((x) => {
    const parsed = destinationSchema.safeParse(x);
    return parsed.success ? [parsed.data] : [];
  });
}

// --- Forecast ---
const numberList = z.array(z.number().finite());

const forecastSchema = z
  .object({
    time: z.array(z.string().refine(validDate)),
    temperature_2m_max: numberList,
    temperature_2m_min: numberList,
    weather_code: z.array(z.number().int().min(0).max(99)),
    precipitation_probability_max: z.array(
      z.number().finite().min(0).max(100).nullable(),
    ),
  })
  .refine((f) => Object.values(f).every((a) => a.length === f.time.length));
// Providers can return a partial final forecast day. Preserve complete days only.
const liveForecastSchema = z
  .object({
    time: z.array(z.string().refine(validDate)),
    temperature_2m_max: z.array(z.number().finite().nullable()),
    temperature_2m_min: z.array(z.number().finite().nullable()),
    weather_code: z.array(z.number().int().min(0).max(99).nullable()),
    precipitation_probability_max: z.array(
      z.number().finite().min(0).max(100).nullable(),
    ),
  })
  .refine((f) => Object.values(f).every((a) => a.length === f.time.length))
  .transform((f) => {
    const indexes = f.time
      .map((_, i) => i)
      .filter(
        (i) =>
          f.temperature_2m_max[i] !== null &&
          f.temperature_2m_min[i] !== null &&
          f.weather_code[i] !== null,
      );
    return {
      time: indexes.map((i) => f.time[i]!),
      temperature_2m_max: indexes.map((i) => f.temperature_2m_max[i]!),
      temperature_2m_min: indexes.map((i) => f.temperature_2m_min[i]!),
      weather_code: indexes.map((i) => f.weather_code[i]!),
      precipitation_probability_max: indexes.map(
        (i) => f.precipitation_probability_max[i] ?? null,
      ),
    };
  })
  .pipe(
    forecastSchema.refine(
      (f) => f.time.length > 0,
      "No complete forecast days.",
    ),
  );

export type Forecast = z.infer<typeof forecastSchema>;

/** Live data with the time it was fetched and whether it came from the saved copy. */
export interface DataResult<T> {
  data: T;
  fetchedAt: string;
  cached: boolean;
}

/** The saved copy of a response, if it is still valid. */
function readSaved<T>(key: string, schema: z.ZodType<T>): DataResult<T> | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    const result = z
      .object({ data: schema, fetchedAt: z.string().datetime() })
      .safeParse(raw);
    return result.success ? { ...result.data, cached: true } : null;
  } catch {
    return null;
  }
}

/** Saves a response for offline use. A full quota is ignored: the data is a convenience. */
function writeSaved<T>(key: string, value: DataResult<T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Optional cache failure must not break live data. */
  }
}

/**
 * The 16-day forecast for a destination. Falls back to the saved copy (marked as saved) when
 * offline.
 */
export async function fetchForecast(
  d: Destination,
  force = false,
): Promise<DataResult<Forecast>> {
  const key = weatherCacheKey(d.latitude, d.longitude);
  try {
    const url =
      "https://api.open-meteo.com/v1/forecast?" +
      new URLSearchParams({
        latitude: String(d.latitude),
        longitude: String(d.longitude),
        daily:
          "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max",
        timezone: "auto",
        forecast_days: "16",
      });
    const raw = await getJSON(url, undefined, force);
    const data = z.object({ daily: liveForecastSchema }).parse(raw).daily;
    const value = {
      data,
      fetchedAt: memory.get(url)!.fetchedAt,
      cached: false,
    };
    writeSaved(key, value);
    return value;
  } catch (error) {
    const saved = readSaved(key, forecastSchema);
    if (saved) return saved;
    if (error instanceof z.ZodError)
      throw new Error(
        "The weather provider has no complete forecast available. Try again later.",
        {
          cause: error,
        },
      );
    throw error;
  }
}

// --- Exchange rates ---
const rateSchema = z.object({
  rate: z.number().finite().positive(),
  date: z.string().refine(validDate),
});

/**
 * The reference rate between two currencies from Frankfurter, with the same saved-copy fallback.
 */
export async function fetchExchange(
  from: string,
  to: string,
): Promise<DataResult<z.infer<typeof rateSchema>>> {
  if (from === to)
    return {
      data: { rate: 1, date: new Date().toISOString().slice(0, 10) },
      fetchedAt: new Date().toISOString(),
      cached: false,
    };
  const key = rateCacheKey(from, to);
  try {
    const url =
      "https://api.frankfurter.dev/v2/rates?" +
      new URLSearchParams({ base: from, quotes: to });
    const raw = await getJSON(url);
    const [data] = z.array(rateSchema).min(1).parse(raw);
    const value = {
      data: data!,
      fetchedAt: memory.get(url)!.fetchedAt,
      cached: false,
    };
    writeSaved(key, value);
    return value;
  } catch (error) {
    const saved = readSaved(key, rateSchema);
    if (saved) return saved;
    if (error instanceof z.ZodError)
      throw new Error(
        "The data provider returned an unexpected response. Please try again later.",
        { cause: error },
      );
    throw error;
  }
}
