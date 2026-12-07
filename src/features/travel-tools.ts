/**
 * TripQuest: travel tools.
 *
 * Route stops, paid expenses, reordering activities (drag and drop, or the up and down buttons),
 * moving them between days, and personal covers.
 */

import { z } from "zod";
import {
  primaryDays,
  expenseSchema,
  stopSchema,
  tripDays,
  tripSchema,
  moveActivity,
  orderedActivities,
  categoryLabels,
  categories,
  type Trip,
  type Destination,
} from "../core/models";
import { destinations } from "../core/destinations";
import {
  hydratePhotos,
  releasePhotoURLs,
  preparePhoto,
  savePhoto,
  deletePhoto,
} from "../services/photos";
import type { ViewState } from "../ui/views";
import {
  openDialog,
  closeDialog,
  showError,
  confirmDialog,
} from "../ui/dialogs";
import { escapeHTML as e, prettyDate } from "../ui/format";
import { attachLocationSearch } from "./location-search";

// --- Types ---
/**
 * What the controller gives the travel tools: state, the owner, and its save and render functions.
 */
interface Context {
  state: ViewState;
  owner: () => string;
  updateTrip: (change: (trip: Trip) => void) => boolean;
  render: (focus?: string) => void;
  notify: (message: string) => void;
  editActivity: (id: string) => void;
  refreshWeather: () => void;
}

// --- Travel tools ---
/** Route stops, expenses, activity moves, and custom covers, with their dialogs. */
export function createTravelTools(ctx: Context) {
  let cleanup: (() => void) | undefined;
  let generation = 0;
  const trip = () =>
    ctx.state.workspace.trips.find((t) => t.id === ctx.state.active);

  // --- Screen lifecycle ---
  /** Cancels pending work of the current screen and releases its maps and photo URLs. */
  function dispose() {
    generation++;
    cleanup?.();
    cleanup = undefined;
    releasePhotoURLs();
  }

  /** Fills in photos and loads the map for a newly rendered screen. */
  function mount(root: HTMLElement) {
    const gen = generation;
    void hydratePhotos(root, ctx.owner());
    const current = trip(),
      container = root.querySelector<HTMLElement>("#trip-map");
    if (current && container) {
      void import("./map")
        .then((module) => {
          if (gen !== generation || !container.isConnected) return;
          cleanup = module.mountTripMap(
            container,
            current,
            ctx.state.day,
            ctx.editActivity,
          );
        })
        .catch(() => {
          const status = root.querySelector("[data-map-status]");
          if (status)
            status.textContent =
              "The map could not load. Try again when connected.";
        });
    }
  }

  // --- Dialogs ---
  /** The add or edit route city dialog. */
  function route(editId?: string) {
    const t = trip();
    if (!t) return;
    const editing = t.stops.find((s) => s.id === editId);
    let selected: Destination | undefined = editing?.destination;
    const available = primaryDays({
      ...t,
      stops: t.stops.filter((s) => s.id !== editId),
    });
    const suggested =
      available.length > 1 ? available[1] : (available[0] ?? t.start);
    const d = openDialog(
      "One trip. A clear route.",
      "DESTINATIONS WITHIN THIS TRIP",
      /* HTML */ `<p class="dialog-copy">
          The trip runs from ${prettyDate(t.start)} to ${prettyDate(t.end)}.
          ${e(t.destination.name)} is your primary destination. Each additional
          city takes selected days within this trip; it is not a separate trip.
        </p>
        <div class="route-stops">
          <div>
            <span
              ><strong>${e(t.destination.name)} · Primary</strong
              ><small
                >${primaryDays(t).length} assigned
                ${primaryDays(t).length === 1 ? "day" : "days"}</small
              ></span
            ><span class="muted">Change in Edit trip</span>
          </div>
          ${[...t.stops]
            .sort((a, b) => a.start.localeCompare(b.start))
            .map(
              (s) =>
                /* HTML */ `<div>
                  <span
                    ><strong>${e(s.destination.name)}</strong
                    ><small
                      >${prettyDate(s.start)} - ${prettyDate(s.end)}</small
                    ></span
                  >
                  <div class="route-stop-actions">
                    <button class="text-button" data-edit-stop="${e(s.id)}">
                      Edit</button
                    ><button
                      class="text-button text-danger"
                      data-remove-stop="${e(s.id)}"
                    >
                      Remove
                    </button>
                  </div>
                </div>`,
            )
            .join("")}
        </div>
        <form id="stop-form">
          <h3>${editing ? "Edit destination" : "Add a destination"}</h3>
          <label
            >City<input
              data-location-search
              autocomplete="off"
              placeholder="Search any city"
              value="${editing ? e(editing.destination.name + ", " + editing.destination.country) : ""}"
              required
          /></label>
          <div data-location-results aria-live="polite"></div>
          <div class="preset-chips">
            ${destinations.map((d) => /* HTML */ `<button type="button" class="chip" data-location-preset="${d.key}">${d.label}</button>`).join("")}
          </div>
          <div class="form-columns">
            <label
              >First day<input
                type="date"
                name="start"
                value="${editing?.start ?? suggested}"
                min="${t.start}"
                max="${t.end}"
                required /></label
            ><label
              >Last day<input
                type="date"
                name="end"
                value="${editing?.end ?? suggested}"
                min="${t.start}"
                max="${t.end}"
                required
            /></label>
          </div>
          <p class="form-hint">
            Dates include both first and last day. Additional cities cannot
            share a day, repeat the primary city, or occupy every day of the
            trip. Keep at least one day for ${e(t.destination.name)}. Separate
            alternative trips may use the same dates.
          </p>
          <p id="form-error" class="form-error" role="alert" tabindex="-1"></p>
          <div class="dialog-footer">
            ${editing ? '<button type="button" id="cancel-stop-edit" class="text-button">Cancel edit</button>' : "<span>One city per calendar day.</span>"}<button
              class="button primary"
              type="submit"
            >
              ${editing ? "Save destination" : "Add destination"}
            </button>
          </div>
        </form>`,
      true,
    );
    attachLocationSearch(d, (value) => {
      selected = value;
    });
    d.querySelector("[data-location-search]")!.addEventListener(
      "location-cleared",
      () => {
        selected = undefined;
      },
    );
    d.querySelector("#cancel-stop-edit")?.addEventListener("click", () =>
      route(),
    );
    d.querySelectorAll<HTMLButtonElement>("[data-edit-stop]").forEach((b) =>
      b.addEventListener("click", () => route(b.dataset.editStop)),
    );
    d.querySelectorAll<HTMLButtonElement>("[data-remove-stop]").forEach((b) =>
      b.addEventListener("click", () => {
        const stop = t.stops.find((s) => s.id === b.dataset.removeStop)!;
        confirmDialog(
          "Remove this destination?",
          `Days assigned to ${stop.destination.name} will return to ${t.destination.name}. Activities and their saved coordinates stay in place; review them if their city changes.`,
          "Remove destination",
          () => {
            if (
              ctx.updateTrip((t) => {
                t.stops = t.stops.filter((s) => s.id !== stop.id);
              })
            ) {
              ctx.render();
              route();
              ctx.refreshWeather();
              ctx.notify("Destination removed. Activities were kept.");
            }
          },
        );
      }),
    );
    d.querySelector<HTMLFormElement>("#stop-form")!.onsubmit = (event) => {
      event.preventDefault();
      if (!selected) {
        showError("Choose a city from search results or suggestions.");
        return;
      }
      const data = new FormData(event.currentTarget as HTMLFormElement);
      try {
        const stop = stopSchema.parse({
          id: editing?.id ?? crypto.randomUUID(),
          destination: selected,
          start: String(data.get("start")),
          end: String(data.get("end")),
        });
        const stops = editing
          ? t.stops.map((s) => (s.id === editing.id ? stop : s))
          : [...t.stops, stop];
        tripSchema.parse({ ...t, stops });
        if (
          ctx.updateTrip((t) => {
            t.stops = stops;
          })
        ) {
          closeDialog();
          ctx.render();
          ctx.refreshWeather();
          ctx.notify(
            editing
              ? "Destination updated. Review activities on the affected days."
              : "Destination added to your route.",
          );
        }
      } catch (error) {
        showError(
          error instanceof z.ZodError
            ? error.issues[0]!.message
            : "Check the destination dates.",
        );
      }
    };
  }

  /** The add or edit expense dialog. */
  function expense(id?: string) {
    const t = trip();
    if (!t) return;
    const old = t.expenses.find((x) => x.id === id);
    const d = openDialog(
      old ? "Edit paid expense" : "A little expense, accounted for.",
      "ACTUAL SPENDING",
      /* HTML */ `<form id="expense-form">
        <label
          >Expense<input
            name="title"
            maxlength="100"
            value="${e(old?.title ?? "")}"
            placeholder="Dinner, train tickets, hotel..."
            required
        /></label>
        <div class="form-columns">
          <label
            >Amount (${t.currency})<input
              name="amount"
              type="number"
              min="0"
              max="100000000"
              step="0.01"
              value="${old?.amount ?? 0}"
              required /></label
          ><label
            >Date<input
              name="date"
              type="date"
              min="${t.start}"
              max="${t.end}"
              value="${old?.date ?? ctx.state.day ?? t.start}"
              required
          /></label>
        </div>
        <label
          >Category<select name="category">
            ${categories.map((c) => /* HTML */ `<option value="${c}" ${c === (old?.category ?? "other") ? "selected" : ""}>${categoryLabels[c]}</option>`).join("")}
          </select></label
        ><label
          >Paid by (optional)<input
            name="paidBy"
            maxlength="60"
            value="${e(old?.paidBy ?? "")}"
            placeholder="A name for your records"
        /></label>
        <p id="form-error" class="form-error" role="alert" tabindex="-1"></p>
        <div class="dialog-footer">
          ${old ? '<button type="button" id="delete-expense" class="text-button text-danger">Remove expense</button>' : "<span>Amounts use the trip currency.</span>"}<button
            class="button primary"
            type="submit"
          >
            Save expense
          </button>
        </div>
      </form>`,
    );
    d.querySelector<HTMLFormElement>("#expense-form")!.onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget as HTMLFormElement);
      const parsed = expenseSchema.safeParse({
        id: old?.id ?? crypto.randomUUID(),
        title: data.get("title"),
        amount: Number(data.get("amount")),
        date: data.get("date"),
        category: data.get("category"),
        paidBy: data.get("paidBy"),
      });
      if (!parsed.success) {
        showError(parsed.error.issues[0]!.message);
        return;
      }
      if (
        ctx.updateTrip((t) => {
          t.expenses = old
            ? t.expenses.map((x) => (x.id === old.id ? parsed.data : x))
            : [...t.expenses, parsed.data];
        })
      ) {
        closeDialog();
        ctx.render();
        ctx.notify("Paid expense saved.");
      }
    };
    d.querySelector("#delete-expense")?.addEventListener("click", () => {
      if (
        ctx.updateTrip((t) => {
          t.expenses = t.expenses.filter((x) => x.id !== old?.id);
        })
      ) {
        closeDialog();
        ctx.render();
        ctx.notify("Expense removed.");
      }
    });
  }

  /** The move-to-day dialog for an activity. */
  function move(id: string) {
    const t = trip();
    if (!t) return;
    const a = t.activities.find((a) => a.id === id);
    if (!a) return;
    const d = openDialog(
      "Make room for a change of plan.",
      "MOVE ACTIVITY",
      /* HTML */ `<form id="move-form">
        <p class="dialog-copy">${e(a.title)}</p>
        <label
          >Move to day<select name="day">
            ${tripDays(t.start, t.end)
              .map(
                (day) =>
                  /* HTML */ `<option
                    value="${day}"
                    ${day === a.date ? "selected" : ""}
                  >
                    ${prettyDate(day, { weekday: "long", month: "short", day: "numeric" })}
                  </option>`,
              )
              .join("")}
          </select></label
        >
        <p class="form-hint">
          The scheduled time stays the same. You can edit it separately.
        </p>
        <button class="button primary full">Move activity</button>
      </form>`,
    );
    d.querySelector<HTMLFormElement>("#move-form")!.onsubmit = (event) => {
      event.preventDefault();
      const day = String(
        new FormData(event.currentTarget as HTMLFormElement).get("day"),
      );
      if (
        ctx.updateTrip((trip) => {
          Object.assign(trip, moveActivity(trip, id, day, 1000));
        })
      ) {
        ctx.state.day = day;
        closeDialog();
        ctx.render();
        ctx.refreshWeather();
        ctx.notify("Activity moved.");
      }
    };
  }

  /** The personal cover upload dialog. */
  function cover() {
    const t = trip();
    if (!t) return;
    const d = openDialog(
      "A cover that feels like your trip.",
      "YOUR OWN PHOTOGRAPH",
      /* HTML */ `<form id="photo-form">
        <label
          >Choose a photo<input
            name="cover"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
        /></label>
        <p class="form-hint">
          JPEG, PNG or WebP, up to 10 MB and 40 megapixels. Images are resized
          and stored on this device in IndexedDB.
        </p>
        <p id="form-error" role="alert" tabindex="-1" class="form-error"></p>
        <div class="dialog-footer">
          ${t.coverPhoto ? '<button type="button" id="remove-cover" class="text-button">Use destination cover</button>' : "<span>Only on this device.</span>"}<button
            class="button primary"
          >
            Save photo
          </button>
        </div>
      </form>`,
    );
    d.querySelector<HTMLFormElement>("#photo-form")!.onsubmit = (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const file = new FormData(form).get("cover");
      if (!(file instanceof File) || !file.size) return;
      const button = form.querySelector<HTMLButtonElement>(
        'button[type="submit"],button.primary',
      )!;
      button.disabled = true;
      const owner = ctx.owner(),
        tripId = t.id;
      void preparePhoto(file)
        .then(async (blob) => {
          const id = crypto.randomUUID();
          await savePhoto(owner, id, blob);
          if (
            !d.open ||
            !form.isConnected ||
            ctx.owner() !== owner ||
            trip()?.id !== tripId
          ) {
            await deletePhoto(owner, id);
            return;
          }
          if (
            ctx.updateTrip((t) => {
              t.coverPhoto = id;
            })
          ) {
            closeDialog();
            ctx.render();
            ctx.notify("Personal cover saved.");
          } else await deletePhoto(owner, id);
        })
        .catch((error) =>
          showError(
            error instanceof Error
              ? error.message
              : "Could not save this photo.",
          ),
        )
        .finally(() => {
          button.disabled = false;
        });
    };
    d.querySelector("#remove-cover")?.addEventListener("click", () => {
      if (
        ctx.updateTrip((t) => {
          delete t.coverPhoto;
        })
      ) {
        closeDialog();
        ctx.render();
        ctx.notify("Destination cover restored.");
      }
    });
  }

  // --- Actions ---
  /**
   * Runs a travel-tool action from the controller. Returns false if the action is not one of them.
   */
  function handle(name: string | undefined, target: HTMLElement): boolean {
    if (name === "route") route();
    else if (name === "add-expense") expense();
    else if (name === "edit-expense") expense(target.dataset.id);
    else if (name === "move-activity") move(target.dataset.id!);
    else if (name === "custom-cover") cover();
    else if (name === "activity-up" || name === "activity-down") {
      const t = trip();
      if (t) {
        const items = orderedActivities(t, ctx.state.day),
          index = items.findIndex((a) => a.id === target.dataset.id);
        if (
          ctx.updateTrip((t) =>
            Object.assign(
              t,
              moveActivity(
                t,
                target.dataset.id!,
                ctx.state.day,
                index + (name === "activity-up" ? -1 : 1),
              ),
            ),
          )
        )
          ctx.render(
            `[data-action="move-activity"][data-id="${CSS.escape(target.dataset.id!)}"]`,
          );
      }
    } else return false;
    return true;
  }

  /** Places a dragged activity on a day, before another activity or at the end. */
  function drop(id: string, day: string, before?: string) {
    const t = trip();
    if (!t || before === id) return;
    const list = orderedActivities(t, day).filter((a) => a.id !== id),
      index = before ? list.findIndex((a) => a.id === before) : list.length;
    if (
      ctx.updateTrip((t) =>
        Object.assign(
          t,
          moveActivity(t, id, day, index < 0 ? list.length : index),
        ),
      )
    ) {
      ctx.state.day = day;
      ctx.render();
      ctx.refreshWeather();
      ctx.notify("Activity order updated. Scheduled times are unchanged.");
    }
  }

  return { dispose, mount, handle, drop };
}
