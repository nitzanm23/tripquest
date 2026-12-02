/**
 * TripQuest: photo tests.
 *
 * Cover storage in IndexedDB (fake-indexeddb), per-owner cleanup, and photo backups.
 */

import { test } from "vitest";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {
  savePhoto,
  getPhoto,
  deletePhoto,
  preparePhoto,
  photoBackupSchema,
  deleteOwnerPhotos,
} from "../src/services/photos.ts";

test("photo storage completes transactions and isolates identical IDs between users", async () => {
  const id = crypto.randomUUID();
  await savePhoto("a", id, new Blob(["a"], { type: "image/webp" }));
  await savePhoto("b", id, new Blob(["b"], { type: "image/webp" }));
  assert.equal(await (await getPhoto("a", id))!.text(), "a");
  assert.equal(await (await getPhoto("b", id))!.text(), "b");
  await deletePhoto("a", id);
  assert.equal(await getPhoto("a", id), undefined);
  assert.equal(await (await getPhoto("b", id))!.text(), "b");
});

test("unsupported and oversized uploads are rejected before decoding", async () => {
  await assert.rejects(
    preparePhoto(new Blob(["<svg/>"], { type: "image/svg+xml" })),
    /JPEG/,
  );
  await assert.rejects(
    preparePhoto(
      new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: "image/png" }),
    ),
    /10 MB/,
  );
});

test("photo backups reject external URLs and unsupported media types", () => {
  const id = crypto.randomUUID();
  assert.equal(
    photoBackupSchema.safeParse({ id, data: "https://example.com/photo.png" })
      .success,
    false,
  );
  assert.equal(
    photoBackupSchema.safeParse({
      id,
      data: "data:image/svg+xml;base64,PHN2Zy8+",
    }).success,
    false,
  );
  assert.equal(
    photoBackupSchema.safeParse({ id, data: "data:image/webp;base64,V0VCUA==" })
      .success,
    true,
  );
});

test("workspace photo reset clears only the specified owner", async () => {
  const id = crypto.randomUUID();
  await savePhoto("reset-a", id, new Blob(["a"]));
  await savePhoto("reset-b", id, new Blob(["b"]));
  await deleteOwnerPhotos("reset-a");
  assert.equal(await getPhoto("reset-a", id), undefined);
  assert.equal(await (await getPhoto("reset-b", id))!.text(), "b");
});
