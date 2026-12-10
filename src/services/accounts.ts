/**
 * TripQuest: local accounts.
 *
 * Registration, sign-in, remembered sessions, and the guest workspace. Passwords are hashed with
 * PBKDF2-SHA-256 (600,000 iterations, a random salt per account). Only the hash is saved. This is
 * a browser demonstration, not a server security boundary.
 */

import { z } from "zod";
import { STORAGE_KEYS, userWorkspaceKey } from "../core/storage-keys";
import { STORAGE_KEY, type StorageLike } from "./storage";

const ACCOUNTS = STORAGE_KEYS.accounts;

const SESSION = STORAGE_KEYS.session;

// --- Types ---
/** Who is using the app: a local account or the guest. */
export interface Identity {
  id: string;
  name: string;
  email: string;
  guest: boolean;
}

export const guest: Identity = {
  id: "guest",
  name: "Guest",
  email: "",
  guest: true,
};

const accountSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(50),
  email: z.string().email().max(200),
  salt: z.string().regex(/^[0-9a-f]{32}$/),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});

type Account = z.infer<typeof accountSchema>;

const sessionSchema = z.object({
  id: z.string(),
  expires: z.number().finite(),
});

// --- Accounts ---
/** The saved accounts, validated (at most 30). */
function listAccounts(): Account[] {
  const raw = localStorage.getItem(ACCOUNTS);
  return raw === null
    ? []
    : z.array(accountSchema).max(30).parse(JSON.parse(raw));
}

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** PBKDF2-SHA-256 hash of a password with the given salt, as hex. */
export async function passwordHash(
  password: string,
  salt: string,
): Promise<string> {
  const saltBytes = Uint8Array.from(salt.match(/.{2}/g) ?? [], (s) =>
    parseInt(s, 16),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return hex(
    new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          salt: saltBytes,
          iterations: 600000,
        },
        key,
        256,
      ),
    ),
  );
}

/**
 * Creates a local account with a random salt and returns its identity. Emails are unique and case-
 * insensitive.
 */
export async function registerAccount(
  name: string,
  email: string,
  password: string,
): Promise<Identity> {
  const input = z
    .object({
      name: z.string().trim().min(1).max(50),
      email: z.string().trim().toLowerCase().email().max(200),
      password: z.string().min(8).max(128),
    })
    .parse({ name, email, password });
  const accounts = listAccounts();
  if (accounts.some((a) => a.email === input.email))
    throw new Error("This email is already registered in this browser.");
  if (accounts.length >= 30)
    throw new Error("This browser has reached the local account limit.");
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const a = {
    id: crypto.randomUUID(),
    name: input.name,
    email: input.email,
    salt,
    hash: await passwordHash(input.password, salt),
  };
  const latest = listAccounts();
  if (latest.some((item) => item.email === input.email))
    throw new Error("This email is already registered in this browser.");
  if (latest.length >= 30)
    throw new Error("This browser has reached the local account limit.");
  latest.push(a);
  localStorage.setItem(ACCOUNTS, JSON.stringify(latest));
  return { id: a.id, name: a.name, email: a.email, guest: false };
}

/**
 * Checks an email and password and returns the identity. The hashes are compared in constant time,
 * and a wrong email or password gets the same error.
 */
export async function loginAccount(
  email: string,
  password: string,
): Promise<Identity> {
  z.string().min(8).max(128).parse(password);
  const a = listAccounts().find((a) => a.email === email.trim().toLowerCase());
  if (!a) throw new Error("Email or password is incorrect.");
  const hash = await passwordHash(password, a.salt);
  let diff = 0;
  for (let i = 0; i < hash.length; i++)
    diff |= hash.charCodeAt(i) ^ a.hash.charCodeAt(i);
  if (diff !== 0) throw new Error("Email or password is incorrect.");
  return { id: a.id, name: a.name, email: a.email, guest: false };
}

// --- Sessions ---
/** Saves the session: 12 hours in sessionStorage, or 7 days in localStorage with "Remember me". */
export function rememberIdentity(identity: Identity, remember: boolean): void {
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
  (remember ? localStorage : sessionStorage).setItem(
    SESSION,
    JSON.stringify({
      id: identity.id,
      expires: Date.now() + (remember ? 7 * 86400000 : 12 * 3600000),
    }),
  );
}

/** The signed-in identity, or null when there is no valid, unexpired session. */
export function currentIdentity(): Identity | null {
  try {
    const raw =
      sessionStorage.getItem(SESSION) ?? localStorage.getItem(SESSION);
    if (!raw) return null;
    const s = sessionSchema.parse(JSON.parse(raw));
    if (s.expires <= Date.now()) return null;
    if (s.id === "guest") return guest;
    const a = listAccounts().find((a) => a.id === s.id);
    return a ? { id: a.id, name: a.name, email: a.email, guest: false } : null;
  } catch {
    return null;
  }
}

/** Ends the session. Saved trips stay on this device. */
export function signOut(): void {
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
}

// --- Per-owner storage ---
/** Storage key of an owner's workspace. */
export function workspaceKey(id: string): string {
  return userWorkspaceKey(id);
}

/**
 * A storage that reads and writes only one owner's workspace, so accounts never see each other's
 * trips.
 */
export function scopedStorage(id: string): StorageLike {
  return {
    getItem: (key) =>
      localStorage.getItem(key === STORAGE_KEY ? workspaceKey(id) : key),
    setItem: (key, value) =>
      localStorage.setItem(key === STORAGE_KEY ? workspaceKey(id) : key, value),
    removeItem: (key) =>
      localStorage.removeItem(key === STORAGE_KEY ? workspaceKey(id) : key),
  };
}
