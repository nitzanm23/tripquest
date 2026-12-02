/**
 * TripQuest: formatting.
 *
 * HTML escaping, money and date formatting, JSON downloads, and asset URLs that follow the deploy
 * base path.
 */

// --- Escaping ---
/** Escapes a value for use in HTML text or attributes. Every user value goes through this. */
export function escapeHTML(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}

// --- Formatting ---
/** An amount in a currency with up to two decimals, such as "€640.00". */
export function money(amount: number, currency: string): string {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * A YYYY-MM-DD date as readable text, such as "Dec 3". The date never shifts with the user's
 * timezone.
 */
export function prettyDate(
  value: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
): string {
  return new Date(value + "T12:00:00Z").toLocaleDateString("en", {
    ...options,
    timeZone: "UTC",
  });
}

/** Today's date in the user's timezone, as YYYY-MM-DD. */
export function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** A saved time as readable text, for "Updated" labels. */
export function timestamp(value: string): string {
  return new Date(value).toLocaleString("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// --- Files and assets ---
/** Downloads a value as a formatted JSON file. */
export function downloadJSON(value: unknown, name: string): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A public asset URL that follows the deploy base path (such as /tripquest/). */
export function asset(path: string): string {
  return import.meta.env.BASE_URL + path.replace(/^\//, "");
}
