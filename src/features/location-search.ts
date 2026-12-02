/**
 * TripQuest: destination search.
 *
 * Search-as-you-type for cities in the route dialog. A new keystroke cancels the previous request.
 */

import type { Destination } from "../core/models";
import { presetDestination } from "../core/destinations";
import { searchCities } from "../services/api";
import { escapeHTML as e } from "../ui/format";

/**
 * Turns the [data-location-search] field of a dialog into a city search and calls `onSelect` with
 * the chosen city.
 */
export function attachLocationSearch(
  dialog: HTMLDialogElement,
  onSelect: (destination: Destination) => void,
): void {
  const input = dialog.querySelector<HTMLInputElement>(
    "[data-location-search]",
  )!;
  const results = dialog.querySelector<HTMLElement>("[data-location-results]")!;
  let timer: ReturnType<typeof setTimeout>;
  let abort: AbortController | undefined;
  const choose = (d: Destination) => {
    onSelect(d);
    input.value = d.name + ", " + d.country;
    results.innerHTML =
      '<p class="selected-destination">Destination selected</p>';
  };

  dialog
    .querySelectorAll<HTMLButtonElement>("[data-location-preset]")
    .forEach((b) =>
      b.addEventListener("click", () => {
        abort?.abort();
        clearTimeout(timer);
        const d = presetDestination(b.dataset.locationPreset!);
        if (d) choose(d);
      }),
    );
  input.addEventListener("input", () => {
    abort?.abort();
    clearTimeout(timer);
    const q = input.value.trim();
    results.textContent =
      q.length < 2 ? "Type at least two characters." : "Searching cities...";
    input.dispatchEvent(new CustomEvent("location-cleared"));
    if (q.length < 2) return;
    const control = new AbortController();
    abort = control;
    timer = setTimeout(() => {
      void searchCities(q, control.signal)
        .then((items) => {
          if (control.signal.aborted || !dialog.open || !input.isConnected)
            return;
          results.innerHTML =
            items
              .map(
                (d, i) =>
                  /* HTML */ `<button
                    class="city-result"
                    type="button"
                    data-location-index="${i}"
                  >
                    <span
                      ><strong>${e(d.name)}</strong
                      ><small>${e(d.country)}</small></span
                    >
                  </button>`,
              )
              .join("") || "No results found.";
          results
            .querySelectorAll<HTMLButtonElement>("[data-location-index]")
            .forEach((b) =>
              b.addEventListener("click", () =>
                choose(items[Number(b.dataset.locationIndex)]!),
              ),
            );
        })
        .catch(() => {
          if (!control.signal.aborted && dialog.open && input.isConnected)
            results.textContent =
              "City search is unavailable. Try a suggested city or retry online.";
        });
    }, 350);
  });

  dialog.addEventListener(
    "dialogdispose",
    () => {
      abort?.abort();
      clearTimeout(timer);
    },
    { once: true },
  );
  dialog.addEventListener(
    "close",
    () => {
      abort?.abort();
      clearTimeout(timer);
    },
    { once: true },
  );
}
