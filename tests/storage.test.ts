/**
 * TripQuest: storage tests.
 *
 * Saving, loading, backups, quota errors, and the storage key convention.
 */

import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STORAGE_KEYS, userWorkspaceKey } from "../src/core/storage-keys.ts";
import { createSampleTrip } from "../src/core/destinations.ts";
import { defaultProfile, type Workspace } from "../src/core/models.ts";
import {
  STORAGE_KEY,
  loadWorkspace,
  saveWorkspace,
  parseBackup,
  clearWorkspace,
  type StorageLike,
} from "../src/services/storage.ts";

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

const trip = () => createSampleTrip("2026-11-29");

const workspace = (): Workspace => ({
  version: 1,
  trips: [trip()],
  profile: { ...defaultProfile },
});

test("first visit loads sample content without overwriting another application", () => {
  const store = new MemoryStorage();
  store.setItem("another-app", "keep");
  const result = loadWorkspace(store, trip());
  assert.equal(result.blocked, false);
  assert.equal(result.workspace.trips.length, 1);
  assert.equal(store.getItem("another-app"), "keep");
});

test("corrupt workspace blocks automatic writes and preserves original bytes", () => {
  const store = new MemoryStorage();
  store.setItem(STORAGE_KEY, "{broken");
  const result = loadWorkspace(store, trip());
  assert.equal(result.blocked, true);
  assert.equal(store.getItem(STORAGE_KEY), "{broken");
  assert.ok(result.error);
});

test("empty saved workspace stays empty rather than recreating the sample", () => {
  const store = new MemoryStorage();
  saveWorkspace(store, { ...workspace(), trips: [] });
  assert.equal(loadWorkspace(store, trip()).workspace.trips.length, 0);
});

test("quota error surfaces without replacing stored workspace", () => {
  const store = new MemoryStorage();
  saveWorkspace(store, workspace());
  const before = store.getItem(STORAGE_KEY);
  store.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  assert.throws(() => saveWorkspace(store, { ...workspace(), trips: [] }));
  assert.equal(store.getItem(STORAGE_KEY), before);
});

test("backup parser accepts the release format and rejects malformed items", () => {
  assert.equal(parseBackup(JSON.stringify(workspace())).length, 1);
  for (const text of [
    "{}",
    "null",
    "broken",
    JSON.stringify({ version: 1, trips: [null] }),
  ])
    assert.throws(() => parseBackup(text));
});

test("backup size limits are enforced before parsing", () => {
  assert.throws(() => parseBackup(" ".repeat(30000001)), /smaller than/);
});

test("reset touches only TripQuest workspace keys", () => {
  const store = new MemoryStorage();
  store.setItem("other-project", "keep");
  store.setItem(STORAGE_KEY, "x");
  clearWorkspace(store);
  assert.equal(store.getItem(STORAGE_KEY), null);
  assert.equal(store.getItem("other-project"), "keep");
});

test("storage keys follow name:key:version and the early theme script uses the same key", () => {
  const keys = [...Object.values(STORAGE_KEYS), userWorkspaceKey("guest")];
  for (const key of keys) assert.match(key, /^tripquest:.+:v1$/);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(
    readFileSync("index.html", "utf8").includes(`"${STORAGE_KEYS.theme}"`),
  );
});
