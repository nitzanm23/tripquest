// @vitest-environment happy-dom
/**
 * TripQuest: app tests.
 *
 * The real page in a simulated browser (happy-dom): the entry dialog, the guest workspace, the
 * planner and its tabs, completing an activity, packing, navigation, and saving between visits.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test, vi } from "vitest";

import { STORAGE_KEYS } from "../src/core/storage-keys.ts";

const page = readFileSync("index.html", "utf8");
const body = page.slice(page.indexOf("<body>") + 6, page.indexOf("</body>"));

/** Loads the page and starts the app, as a new visit would. */
async function visit() {
  vi.resetModules();
  document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, "");
  const { startApp } = await import("../src/app/controller.ts");
  startApp();
  await vi.waitFor(() =>
    assert.ok(document.querySelector("#app")?.children.length),
  );
}

/** Clicks the first element matching `selector` and waits for the screen to update. */
async function click(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  assert.ok(element, `Missing ${selector}`);
  element.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Enters as a guest from the entry dialog. */
async function enterAsGuest() {
  await vi.waitFor(() => assert.ok(document.querySelector("#continue-guest")));
  await click("#continue-guest");
  await vi.waitFor(() => assert.ok(document.querySelector(".trip-hero")));
}

const saved = () =>
  JSON.parse(
    localStorage.getItem("tripquest:user:guest:workspace:v1") ?? "null",
  );

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  // The forecast and rates are not part of these tests: every request fails as if offline
  vi.spyOn(globalThis, "fetch").mockRejectedValue(
    new TypeError("Failed to fetch"),
  );
  await visit();
});

test("a first visit asks how to continue before showing any trips", () => {
  assert.equal(document.querySelector("#dialog")?.hasAttribute("open"), true);
  assert.ok(document.querySelector("#continue-guest"));
  assert.equal(document.querySelector(".trip-hero"), null);
});

test("a guest starts with the Lisbon sample trip and its countdown", async () => {
  await enterAsGuest();
  const hero = document.querySelector(".trip-hero")!;
  assert.match(hero.textContent!, /Lisbon/);
  assert.match(
    document.querySelector(".hero-status")!.textContent!,
    /Starts in \d+ days|Starts tomorrow|Day \d+ of \d+|Trip completed/,
  );
  assert.match(document.title, /Lisbon \| TripQuest/);
});

test("the tabs switch between itinerary, budget, and packing", async () => {
  await enterAsGuest();
  await click('[data-action="tab"][data-tab="budget"]');
  assert.match(document.querySelector("#main")!.textContent!, /per person/i);
  await click('[data-action="tab"][data-tab="packing"]');
  assert.ok(document.querySelector("[data-packing]"));
});

test("completing an activity is saved", async () => {
  await enterAsGuest();
  const id = document.querySelector<HTMLElement>(
    '[data-action="complete-activity"]',
  )!.dataset.id;
  await click(`[data-action="complete-activity"][data-id="${id}"]`);
  const button = document.querySelector(
    `[data-action="complete-activity"][data-id="${id}"]`,
  )!;
  assert.equal(button.getAttribute("aria-pressed"), "true");
  const activity = saved().trips[0].activities.find(
    (item: { id: string }) => item.id === id,
  );
  assert.equal(activity.completed, true);
});

test("packing an item is saved and survives a new visit", async () => {
  await enterAsGuest();
  await click('[data-action="tab"][data-tab="packing"]');
  const box = document.querySelector<HTMLInputElement>("[data-packing]")!;
  const id = box.dataset.packing;
  box.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(
    saved().trips[0].packing.find((item: { id: string }) => item.id === id)
      .packed,
    true,
  );
  await visit();
  await click('[data-action="tab"][data-tab="packing"]');
  assert.equal(
    document.querySelector<HTMLInputElement>(`[data-packing="${id}"]`)!.checked,
    true,
  );
});

test("the navigation opens Discover and the trip list", async () => {
  await enterAsGuest();
  await click('[data-action="discover"]');
  assert.ok(document.querySelector('[data-action="preset"]'));
  await click('[data-action="trips"]');
  assert.ok(document.querySelector('[data-action="select-trip"]'));
});

test("an offline forecast shows a friendly message", async () => {
  await enterAsGuest();
  await vi.waitFor(() =>
    assert.match(
      document.querySelector("#main")!.textContent!,
      /could not be reached/,
    ),
  );
  assert.doesNotMatch(document.body.textContent!, /Failed to fetch/);
});

test("the guest session and theme are remembered", async () => {
  await enterAsGuest();
  await click('[data-action="theme"]');
  const theme = localStorage.getItem(STORAGE_KEYS.theme);
  assert.ok(theme);
  await visit();
  assert.ok(
    document.querySelector(".trip-hero"),
    "the guest goes straight to the planner",
  );
  assert.equal(localStorage.getItem(STORAGE_KEYS.theme), theme);
});
