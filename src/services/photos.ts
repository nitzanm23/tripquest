/**
 * TripQuest: personal covers.
 *
 * Uploaded cover photos in IndexedDB: decoded, resized to WebP, stored per owner, and included in
 * backups.
 */

import { z } from "zod";

// --- Database ---
const DB = "tripquest-photos";

const STORE = "covers";

/** A cover photo inside a backup file: its id and WebP data URL. */
export const photoBackupSchema = z.object({
  id: z.string().uuid(),
  data: z
    .string()
    .max(1400000)
    .regex(/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/),
});

export type PhotoBackup = z.infer<typeof photoBackupSchema>;

/** Opens the photo database, creating the covers store on first use. */
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(new Error("Photo storage is unavailable in this browser."));
  });
}

/** Runs one request in a transaction and resolves when the transaction completes. */
async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = operation(tx.objectStore(STORE));
      let value: T;
      req.onsuccess = () => {
        value = req.result;
      };
      tx.oncomplete = () => resolve(value);
      tx.onerror = () =>
        reject(tx.error ?? new Error("Could not save the photo."));
      tx.onabort = () =>
        reject(tx.error ?? new Error("Photo operation was cancelled."));
    });
  } finally {
    db.close();
  }
}

// --- Covers ---
/**
 * Checks an uploaded image (type, size, pixels), resizes it to 1600 px on the longest side, and re-
 * encodes it as WebP.
 */
export async function preparePhoto(file: Blob): Promise<Blob> {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error("Choose a JPEG, PNG or WebP image under 10 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 40000000)
      throw new Error("Choose an image smaller than 40 megapixels.");
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) =>
          b ? resolve(b) : reject(new Error("Could not process this image.")),
        "image/webp",
        0.8,
      ),
    );
    if (blob.type !== "image/webp")
      throw new Error(
        "This browser cannot encode WebP photos. Try a current version of Chrome, Edge, Firefox or Safari.",
      );
    if (blob.size > 1000000)
      throw new Error("This image is too detailed. Choose a smaller photo.");
    return blob;
  } finally {
    bitmap.close();
  }
}

/** Saves a cover for an owner. */
export async function savePhoto(
  owner: string,
  id: string,
  blob: Blob,
): Promise<void> {
  await transaction("readwrite", (s) => s.put(blob, `${owner}:${id}`));
}

/** An owner's cover, or undefined if it is missing. */
export async function getPhoto(
  owner: string,
  id: string,
): Promise<Blob | undefined> {
  return transaction<Blob | undefined>("readonly", (s) =>
    s.get(`${owner}:${id}`),
  );
}

/** Deletes one cover. */
export async function deletePhoto(owner: string, id: string): Promise<void> {
  await transaction("readwrite", (s) => s.delete(`${owner}:${id}`));
}

/** Deletes every cover of an owner (used when local data is reset). */
export async function deleteOwnerPhotos(owner: string): Promise<void> {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const cursor = tx.objectStore(STORE).openKeyCursor();
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current) return;
        if (String(current.key).startsWith(owner + ":"))
          tx.objectStore(STORE).delete(current.key);
        current.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// --- Backups ---
/** The given covers as data URLs for a backup file. Throws if one is missing. */
export async function exportPhotos(
  owner: string,
  ids: string[],
): Promise<PhotoBackup[]> {
  const result: PhotoBackup[] = [];
  for (const id of new Set(ids)) {
    const blob = await getPhoto(owner, id);
    if (!blob)
      throw new Error(
        "A personal cover is missing from this browser. Restore its destination cover before exporting.",
      );
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    result.push({ id, data });
  }
  return result;
}

/** Saves a cover from a backup under the given id, after validating and re-encoding it. */
export async function importPhoto(
  owner: string,
  id: string,
  data: string,
): Promise<void> {
  const parsed = photoBackupSchema.parse({ id, data });
  const bytes = Uint8Array.from(atob(parsed.data.split(",")[1]!), (c) =>
    c.charCodeAt(0),
  );
  const blob = await preparePhoto(new Blob([bytes], { type: "image/webp" }));
  await savePhoto(owner, id, blob);
}

// --- Showing covers ---
/** Object URLs created for the current screen, released before the next render. */
const urls = new Set<string>();

let generation = 0;

/** Releases the object URLs of the previous screen. */
export function releasePhotoURLs(): void {
  generation++;
  urls.forEach((url) => URL.revokeObjectURL(url));
  urls.clear();
}

/**
 * Shows each [data-photo] image's stored cover. If the cover is missing, the bundled destination
 * photo stays.
 */
export async function hydratePhotos(
  root: ParentNode,
  owner: string,
): Promise<void> {
  const run = generation;
  await Promise.all(
    [...root.querySelectorAll<HTMLImageElement>("[data-photo]")].map(
      async (img) => {
        try {
          const blob = await getPhoto(owner, img.dataset.photo!);
          if (blob && img.isConnected && run === generation) {
            const url = URL.createObjectURL(blob);
            urls.add(url);
            img.src = url;
            img.removeAttribute("srcset");
            img.alt = "Personal trip cover";
          }
        } catch {
          /* The bundled destination cover remains available. */
        }
      },
    ),
  );
}
