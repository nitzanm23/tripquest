/**
 * TripQuest: workspace storage.
 *
 * Loads, validates, and saves the workspace, and parses backups. Invalid saved data blocks
 * automatic writes instead of being overwritten.
 */

import {
  defaultProfile,
  workspaceSchema,
  type Workspace,
  type Trip,
} from "../core/models";
import { STORAGE_KEYS } from "../core/storage-keys";

/** Key of the workspace in a scoped storage (see services/accounts.ts). */
export const STORAGE_KEY = STORAGE_KEYS.workspace;

// --- Types ---
/** The subset of the Web Storage API used here, so tests can pass an in-memory storage. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A loaded workspace, with the reason when saved data could not be used. */
export interface LoadResult {
  workspace: Workspace;
  error: string | null;
  blocked: boolean;
}

// --- Load and save ---
/**
 * Loads and validates the saved workspace. Missing data starts from the sample trip; invalid data
 * is reported and `blocked` stops automatic saves.
 */
export function loadWorkspace(
  storage: StorageLike,
  fallback: Trip,
): LoadResult {
  const initial = (): Workspace => ({
    version: 1,
    trips: [fallback],
    profile: { ...defaultProfile },
  });
  try {
    const current = storage.getItem(STORAGE_KEY);
    return {
      workspace:
        current === null
          ? initial()
          : workspaceSchema.parse(JSON.parse(current)),
      error: null,
      blocked: false,
    };
  } catch {
    return {
      workspace: initial(),
      error:
        "Saved data could not be read. Existing data has been preserved. Export your workspace before resetting local data.",
      blocked: true,
    };
  }
}

/**
 * Validates the workspace and saves it. Throws on invalid data or a full quota, leaving the saved
 * copy as it was.
 */
export function saveWorkspace(
  storage: StorageLike,
  workspace: Workspace,
): void {
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify(workspaceSchema.parse(workspace)),
  );
}

// --- Backups ---
/** Reads the trips from a backup file and validates each one. */
export function parseBackup(text: string): Trip[] {
  if (text.length > 30000000)
    throw new Error("Choose a backup smaller than 30 MB.");
  return workspaceSchema.parse(JSON.parse(text)).trips;
}

/** Removes the saved workspace. */
export function clearWorkspace(storage: StorageLike): void {
  storage.removeItem(STORAGE_KEY);
}
