/**
 * TripQuest: account tests.
 *
 * Registration, password hashing, sign-in, sessions, sign-out, and per-owner workspaces.
 */

import { beforeEach, onTestFinished, test, vi } from "vitest";
import assert from "node:assert/strict";
import {
  registerAccount,
  loginAccount,
  currentIdentity,
  rememberIdentity,
  signOut,
  scopedStorage,
  guest,
} from "../src/services/accounts.ts";
import { STORAGE_KEY, clearWorkspace } from "../src/services/storage.ts";

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, "localStorage", {
    value: new Memory(),
    configurable: true,
  });
  Object.defineProperty(globalThis, "sessionStorage", {
    value: new Memory(),
    configurable: true,
  });
});

test("registration normalizes identity, salts password hashes and never persists plaintext", async () => {
  const one = await registerAccount(
    " NM ",
    " NM@example.com ",
    "unique-pass-123",
  );
  const two = await registerAccount(
    "Other",
    "other@example.com",
    "unique-pass-123",
  );
  assert.equal(one.name, "NM");
  assert.equal(one.email, "nm@example.com");
  const raw = localStorage.getItem("tripquest:accounts:v1")!;
  assert.equal(raw.includes("unique-pass-123"), false);
  const records = JSON.parse(raw);
  assert.notEqual(records[0].salt, records[1].salt);
  assert.notEqual(records[0].hash, records[1].hash);
  assert.notEqual(one.id, two.id);
  assert.deepEqual(
    await loginAccount(" NM@example.com ", "unique-pass-123"),
    one,
  );
  await assert.rejects(loginAccount(one.email, "wrong-password"), /incorrect/);
  await assert.rejects(
    registerAccount("Dup", "NM@example.com", "different-password"),
    /already registered/,
  );
});

test("overlapping registrations do not overwrite a completed account in the same tab", async () => {
  const [a, b] = await Promise.all([
    registerAccount("A", "a@example.com", "test-pass-123"),
    registerAccount("B", "b@example.com", "test-pass-123"),
  ]);
  assert.equal(
    JSON.parse(localStorage.getItem("tripquest:accounts:v1")!).length,
    2,
  );
  assert.notEqual(a.id, b.id);
});

test("sessions expire, logout removes session records and preserves saved plans", async () => {
  const a = await registerAccount("NM", "nm@example.com", "test-pass-123");
  rememberIdentity(a, false);
  assert.equal(currentIdentity()?.id, a.id);
  assert.equal(localStorage.getItem("tripquest:session:v1"), null);
  const s = JSON.parse(sessionStorage.getItem("tripquest:session:v1")!);
  sessionStorage.setItem(
    "tripquest:session:v1",
    JSON.stringify({ ...s, expires: Date.now() - 1 }),
  );
  assert.equal(currentIdentity(), null);
  rememberIdentity(a, true);
  assert.ok(localStorage.getItem("tripquest:session:v1"));
  scopedStorage(a.id).setItem(STORAGE_KEY, "plans");
  signOut();
  assert.equal(currentIdentity(), null);
  assert.equal(scopedStorage(a.id).getItem(STORAGE_KEY), "plans");
});

test("account workspaces and guest records remain separate during save and reset", () => {
  const a = scopedStorage("a"),
    b = scopedStorage("b"),
    g = scopedStorage(guest.id);
  a.setItem(STORAGE_KEY, "a-data");
  b.setItem(STORAGE_KEY, "b-data");
  g.setItem(STORAGE_KEY, "guest-data");
  localStorage.setItem("other-app", "keep");
  clearWorkspace(a);
  assert.equal(a.getItem(STORAGE_KEY), null);
  assert.equal(b.getItem(STORAGE_KEY), "b-data");
  assert.equal(g.getItem(STORAGE_KEY), "guest-data");
  assert.equal(localStorage.getItem("other-app"), "keep");
});

test("a session expiring at this exact millisecond is already expired", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: 1000 });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  sessionStorage.setItem(
    "tripquest:session:v1",
    JSON.stringify({ id: "guest", expires: 1000 }),
  );
  assert.equal(currentIdentity(), null);
});
