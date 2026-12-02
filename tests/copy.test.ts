/**
 * TripQuest: copy test.
 *
 * App text and the README use short hyphens, never en or em dashes.
 */

import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(path.join(dir, entry.name))
      : [path.join(dir, entry.name)],
  );
}

test("maintained application text and documentation use short hyphens", () => {
  const maintained = [...files("src"), "index.html", "README.md"];
  const longDashes = new RegExp(
    `[${String.fromCharCode(0x2013, 0x2014)}]`,
    "u",
  );
  for (const file of maintained.filter((f) => /\.(ts|css|md|html)$/.test(f)))
    assert.equal(longDashes.test(readFileSync(file, "utf8")), false, file);
});
