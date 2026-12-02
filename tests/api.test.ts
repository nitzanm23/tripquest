/**
 * TripQuest: live data tests.
 *
 * Response validation, timeouts and cancellation, caching, and the offline fallback.
 */

import { onTestFinished, test, vi } from "vitest";
import assert from "node:assert/strict";
import { presetDestination } from "../src/core/destinations.ts";
import {
  getJSON,
  searchCities,
  fetchExchange,
  fetchForecast,
} from "../src/services/api.ts";

const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });

test("same-currency conversion does not request the network", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(() => {
    throw new Error("Unexpected network call");
  });
  assert.equal((await fetchExchange("EUR", "EUR")).data.rate, 1);
});

test("malformed API rates are rejected", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    response([{ rate: 0, date: "2026-11-29" }]),
  );
  await assert.rejects(fetchExchange("USD", "JPY"));
});

test("successful requests are cached and force refresh bypasses cache", async () => {
  let count = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    count++;
    return response({ result: count });
  });
  const url = "https://example.test/cache";
  await getJSON(url);
  await getJSON(url);
  assert.equal(count, 1);
  await getJSON(url, undefined, true);
  assert.equal(count, 2);
});

test("HTTP failures return meaningful errors", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    response({}, 429),
  );
  await assert.rejects(getJSON("https://example.test/rate-limit"), /busy/);
});

test("network failures return a friendly error", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(getJSON("https://example.test/offline"), {
    message:
      "The service could not be reached. Check your connection and try again.",
  });
});

test("aborted searches cannot reuse a stale response", async () => {
  const controller = new AbortController();
  controller.abort(new DOMException("Aborted", "AbortError"));
  vi.spyOn(globalThis, "fetch").mockImplementation(() => {
    throw new Error("Unexpected call");
  });
  await assert.rejects(
    getJSON("https://example.test/aborted", controller.signal),
    {
      name: "AbortError",
    },
  );
});

test("city results filter malformed entries", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    response({
      results: [
        { name: "Paris", country: "France", latitude: 48, longitude: 2 },
        { name: "Bad", country: "X", latitude: "x", longitude: 2 },
      ],
    }),
  );
  const cities = await searchCities("Paris", new AbortController().signal);
  assert.equal(cities.length, 1);
  assert.equal(cities[0]!.name, "Paris");
});

test("forecast rejects unequal arrays and invalid values", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    response({
      daily: {
        time: ["2026-12-01"],
        temperature_2m_max: [20],
        temperature_2m_min: [],
        weather_code: [0],
        precipitation_probability_max: [0],
      },
    }),
  );
  await assert.rejects(fetchForecast(presetDestination("tokyo")!, true));
});

test("offline forecast fallback is validated and marked cached", async () => {
  const data = {
    time: ["2026-12-01"],
    temperature_2m_max: [20],
    temperature_2m_min: [10],
    weather_code: [0],
    precipitation_probability_max: [null],
  };
  const saved = JSON.stringify({ data, fetchedAt: "2026-11-29T10:00:00.000Z" });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => saved, setItem: () => {} },
  });
  onTestFinished(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("Offline");
  });
  const result = await fetchForecast(presetDestination("rome")!, true);
  assert.equal(result.cached, true);
  assert.equal(result.fetchedAt, "2026-11-29T10:00:00.000Z");
  assert.equal(result.data.precipitation_probability_max[0], null);
});

test("memory cache preserves original data retrieval time", async () => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-11-29T12:00:00Z").getTime(),
  });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const daily = {
    time: ["2026-12-01"],
    temperature_2m_max: [20],
    temperature_2m_min: [10],
    weather_code: [0],
    precipitation_probability_max: [0],
  };
  let calls = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    calls++;
    return response({ daily });
  });
  const first = await fetchForecast(presetDestination("paris")!, true);
  vi.advanceTimersByTime(30000);
  const second = await fetchForecast(presetDestination("paris")!);
  assert.equal(first.fetchedAt, second.fetchedAt);
  assert.equal(calls, 1);
});

test("partial forecast days are omitted while valid dates and values stay aligned", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    response({
      daily: {
        time: ["2026-12-01", "2026-12-02", "2026-12-03"],
        temperature_2m_max: [20, null, 25],
        temperature_2m_min: [10, null, 15],
        weather_code: [0, null, 3],
        precipitation_probability_max: [0, null, null],
      },
    }),
  );
  const result = await fetchForecast(presetDestination("tokyo")!, true);
  assert.deepEqual(result.data.time, ["2026-12-01", "2026-12-03"]);
  assert.deepEqual(result.data.temperature_2m_max, [20, 25]);
  assert.deepEqual(result.data.precipitation_probability_max, [0, null]);
});

test("fully incomplete forecasts fail with readable copy instead of schema internals", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    response({
      daily: {
        time: ["2026-12-01"],
        temperature_2m_max: [null],
        temperature_2m_min: [null],
        weather_code: [null],
        precipitation_probability_max: [null],
      },
    }),
  );
  await assert.rejects(
    fetchForecast(presetDestination("london")!, true),
    /no complete forecast/,
  );
});
