/**
 * TripQuest: theme.
 *
 * Applies the light, dark, or system theme and remembers the choice.
 */

import type { Profile } from "../core/models";
import { STORAGE_KEYS } from "../core/storage-keys";

const media = matchMedia("(prefers-color-scheme: dark)");

let preference: Profile["theme"] = "system";

/**
 * Applies a light, dark, or system theme, remembers it for the next visit, and updates the
 * browser's theme color.
 */
export function applyTheme(value: Profile["theme"]): void {
  preference = value;
  document.documentElement.dataset.theme =
    value === "system" ? (media.matches ? "dark" : "light") : value;
  try {
    localStorage.setItem(STORAGE_KEYS.theme, value);
  } catch {
    /* Theme preference is optional. */
  }
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute(
      "content",
      document.documentElement.dataset.theme === "dark" ? "#0b1220" : "#f6f8fc",
    );
}
media.addEventListener("change", () => {
  if (preference === "system") applyTheme("system");
});
