/**
 * TripQuest: app controller.
 *
 * Owns the workspace state and every user action: entry and accounts, trips, activities, budgets,
 * packing, notes, maps, backups, and the PWA. A change is made on a copy and saved first; the
 * screen updates only after the save succeeds.
 */

import { z } from "zod";
import {
  activitySchema,
  cloneTrip,
  profileSchema,
  tripSchema,
  tripDays,
  destinationForDay,
  orderedActivities,
  saveActivity,
  checkTripEdit,
  type Trip,
  type Workspace,
} from "../core/models";
import { createSampleTrip, presetDestination } from "../core/destinations";
import {
  currentIdentity,
  guest,
  scopedStorage,
  workspaceKey,
  signOut,
  type Identity,
} from "../services/accounts";
import {
  exportPhotos,
  importPhoto,
  photoBackupSchema,
  deletePhoto,
  deleteOwnerPhotos,
} from "../services/photos";
import { calendarFor } from "../services/calendar";
import {
  loadWorkspace,
  parseBackup,
  saveWorkspace,
  STORAGE_KEY,
  type StorageLike,
} from "../services/storage";
import { fetchExchange, fetchForecast, searchCities } from "../services/api";
import { showAccountDialog } from "../features/accounts-ui";
import { createTravelTools } from "../features/travel-tools";
import { applyTheme } from "../features/theme";
import { setupPWA, installApp } from "../features/pwa";
import {
  activeTrip,
  renderWorkspace,
  weatherView,
  type Tab,
  type View,
  type ViewState,
} from "../ui/views";
import {
  activityForm,
  closeDialog,
  confirmDialog,
  openDialog,
  profileForm,
  setupDialog,
  showError,
  tripForm,
} from "../ui/dialogs";
import {
  asset,
  downloadJSON,
  escapeHTML as e,
  money,
  timestamp,
  todayLocal,
} from "../ui/format";
import { icon } from "../ui/icons";

/**
 * Starts the app: loads the workspace of the saved session (or asks who is using it), then renders
 * and wires every action.
 */
export function startApp(): void {
  // --- State ---
  const root = document.querySelector<HTMLElement>("#app")!;
  const fileInput = document.querySelector<HTMLInputElement>("#import-file")!;
  const savedIdentity = currentIdentity();
  let identity: Identity = savedIdentity ?? guest;
  let sessionChosen = !!savedIdentity;
  let storage: StorageLike = scopedStorage(identity.id);
  const loaded = loadWorkspace(storage, createSampleTrip(todayLocal()));
  if (!identity.guest && !loaded.blocked && !storage.getItem(STORAGE_KEY)) {
    loaded.workspace.trips = [];
    loaded.workspace.profile.name = identity.name;
  }

  const state: ViewState = {
    workspace: loaded.workspace,
    active:
      loaded.workspace.trips.find((t) => !t.archived)?.id ??
      loaded.workspace.trips[0]?.id ??
      "",
    day: "",
    tab: "itinerary",
    view: "planner",
    weather: null,
    weatherLoading: false,
    weatherError: "",
    storageError: loaded.error ?? "",
    mobileMenu: false,
    online: navigator.onLine,
    filter: "",
    accountLabel: identity.guest ? "Guest workspace" : identity.email,
  };

  let externalChange = false;
  let contextGeneration = 0;
  let blocked = loaded.blocked,
    weatherGeneration = 0,
    conversionGeneration = 0,
    notesDirty = false,
    toastTimer: ReturnType<typeof setTimeout>,
    toastAction: (() => void) | undefined;
  const tools = createTravelTools({
    state,
    owner: () => identity.id,
    updateTrip,
    render,
    notify,
    editActivity: showActivityEditor,
    refreshWeather: () => {
      void loadWeather();
    },
  });

  // --- Saving and rendering ---
  /** Shows a toast, optionally with an action button such as Undo. */
  function notify(
    message: string,
    action?: { label: string; run: () => void },
  ): void {
    clearTimeout(toastTimer);
    const box = document.querySelector<HTMLElement>("#toast")!;
    box.innerHTML = /* HTML */ `<span>${e(message)}</span
      >${action ? /* HTML */ `<button id="toast-action">${e(action.label)}</button>` : ""}<button
        id="toast-dismiss"
        aria-label="Dismiss notification"
      >
        ${icon("x")}
      </button>`;
    box.classList.add("visible");
    toastAction = action?.run;
    box.querySelector("#toast-action")?.addEventListener("click", () => {
      toastAction?.();
      box.classList.remove("visible");
    });
    box
      .querySelector("#toast-dismiss")!
      .addEventListener("click", () => box.classList.remove("visible"));
    toastTimer = setTimeout(
      () => box.classList.remove("visible"),
      action ? 10000 : 6000,
    );
  }

  /**
   * Applies a change to a copy of the workspace and saves it. The state changes only if the save
   * succeeds.
   */
  function mutate(change: (workspace: Workspace) => void): boolean {
    if (!sessionChosen) return false;
    if (!identity.guest && currentIdentity()?.id !== identity.id) {
      requireEntry();
      return false;
    }
    if (externalChange) {
      notify(
        "This workspace changed in another tab. Reload before saving to avoid overwriting newer plans.",
      );
      return false;
    }
    if (blocked) {
      notify(
        "Local data needs attention. Export a backup, then use Recovery options.",
      );
      return false;
    }
    try {
      const draft = structuredClone(state.workspace);
      change(draft);
      saveWorkspace(storage, draft);
      state.workspace = draft;
      state.storageError = "";
      return true;
    } catch (error) {
      const message =
        error instanceof z.ZodError
          ? (error.issues[0]?.message ??
            "These changes are invalid. Please check the details.")
          : "Could not save. Storage may be full or unavailable. Export a backup before continuing.";
      if (!(error instanceof z.ZodError)) state.storageError = message;
      notify(message);
      return false;
    }
  }

  /** `mutate` for the active trip. */
  function updateTrip(change: (trip: Trip) => void): boolean {
    return mutate((workspace) => {
      const trip = workspace.trips.find((t) => t.id === state.active);
      if (!trip) throw new Error("Trip no longer exists.");
      change(trip);
    });
  }

  /** Renders the screen for the current state and keeps the URL fragment and title in sync. */
  function render(focus?: string): void {
    tools.dispose();
    if (!sessionChosen) {
      root.innerHTML = /* HTML */ `<main class="welcome-screen">
        <img
          src="${asset("brand/logo.svg")}"
          alt="TripQuest"
          width="300"
          height="56"
        />
        <h1>Make room for adventure.</h1>
        <p>Sign in locally or choose guest to open your travel workspace.</p>
        <button class="button primary" data-action="entry">
          Choose how to continue
        </button>
      </main>`;
      document.title = "Welcome | TripQuest";
      history.replaceState(null, "", location.pathname + location.search);
      document.body.style.overflow = "";
      return;
    }
    const trip = activeTrip(state);
    if (state.view === "planner" && !trip) state.view = "trips";
    if (trip && !tripDays(trip.start, trip.end).includes(state.day))
      state.day = trip.start;
    const params = new URLSearchParams({ view: state.view });
    if (state.view === "planner" && trip) {
      params.set("trip", trip.id);
      params.set("day", state.day);
      params.set("tab", state.tab);
    }
    history.replaceState(null, "", "#" + params);
    document.title =
      state.view === "planner" && trip
        ? `${trip.destination.name} | TripQuest`
        : "TripQuest | Make Room for Adventure";
    root.innerHTML = renderWorkspace(state);
    tools.mount(root);
    document.body.style.overflow = state.mobileMenu ? "hidden" : "";
    if (focus) root.querySelector<HTMLElement>(focus)?.focus();
    notesDirty = false;
  }

  // --- Navigation ---
  /** Runs a navigation, asking first when the notes have unsaved changes. */
  function safeNavigate(action: () => void): void {
    if (notesDirty) {
      confirmDialog(
        "Leave these notes behind?",
        "Your notes have unsaved changes. Save them before switching views, or continue without saving.",
        "Continue without saving",
        () => {
          notesDirty = false;
          action();
        },
      );
    } else action();
  }

  /** Opens a trip in the planner on its first day. */
  function selectTrip(id: string): void {
    state.active = id;
    state.view = "planner";
    state.day = "";
    state.tab = "itinerary";
    state.mobileMenu = false;
    state.weather = null;
    state.weatherError = "";
    render();
    void loadWeather();
  }

  // --- Live data ---
  /** Loads the forecast for the selected day's city. A newer request wins over an older one. */
  async function loadWeather(force = false): Promise<void> {
    const trip = activeTrip(state);
    if (!sessionChosen || !trip || state.view !== "planner") return;
    const generation = ++weatherGeneration;
    state.weather = null;
    state.weatherLoading = true;
    state.weatherError = "";
    const panel = root.querySelector("#weather-content");
    if (panel) panel.innerHTML = weatherView(state, trip);
    try {
      const result = await fetchForecast(
        destinationForDay(trip, state.day),
        force,
      );
      if (generation !== weatherGeneration) return;
      state.weather = result;
    } catch (error) {
      if (generation !== weatherGeneration) return;
      state.weatherError =
        error instanceof Error
          ? error.message
          : "The weather service is unavailable. Retry when you’re online.";
    } finally {
      if (generation === weatherGeneration) {
        state.weatherLoading = false;
        const target = root.querySelector("#weather-content");
        if (target && activeTrip(state)?.id === trip.id)
          target.innerHTML = weatherView(state, trip);
      }
    }
  }

  // --- Backups and calendar ---
  /**
   * Downloads trips, preferences, and covers as JSON; invalid saved data is exported raw for
   * repair.
   */
  function exportBackup(): void {
    if (blocked) {
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (raw === null)
          throw new Error("No saved data is available to export.");
        const url = URL.createObjectURL(
          new Blob([raw], { type: "application/json" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "tripquest-saved-data-for-repair.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify(
          "Original saved data exported for repair. Personal photos remain on this device.",
        );
      } catch {
        notify(
          "This browser could not read the original saved data. No records were changed.",
        );
      }
      return;
    }
    if (notesDirty) {
      notify("Save your notes before exporting a backup.");
      return;
    }
    const snapshot = structuredClone(state.workspace),
      owner = identity.id;
    void exportPhotos(
      owner,
      snapshot.trips.flatMap((t) => (t.coverPhoto ? [t.coverPhoto] : [])),
    )
      .then((photos) => {
        const bundle = { ...snapshot, photos };
        if (
          new TextEncoder().encode(JSON.stringify(bundle, null, 2)).byteLength >
          30000000
        )
          throw new Error(
            "This backup is too large. Remove some personal covers before exporting.",
          );
        downloadJSON(bundle, "tripquest-backup.json");
        notify(
          "Trips, preferences and personal photos exported. Passwords are not included.",
        );
      })
      .catch((error) =>
        notify(
          error instanceof Error
            ? error.message
            : "Could not export the photo backup.",
        ),
      );
  }

  /** Downloads the itinerary as an .ics file. */
  function exportCalendar(): void {
    const trip = activeTrip(state);
    if (!trip) return;
    try {
      if (!trip.activities.length) {
        notify("Add an activity before exporting a calendar.");
        return;
      }
      const content = calendarFor(trip);
      const url = URL.createObjectURL(
        new Blob([content], { type: "text/calendar;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "tripquest-itinerary.ics";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(
        trip.activities.every((a) => destinationForDay(trip, a.date).timezone)
          ? "Calendar exported with destination timezone."
          : "Calendar exported. Some destinations have no timezone; those event times are local to your calendar.",
      );
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Calendar export failed.",
      );
    }
  }

  // --- Editors ---
  /** The new or edit trip dialog, with destination search. */
  function showTripEditor(preset?: string, edit = false): void {
    const trip = edit ? activeTrip(state) : undefined;
    let selected =
      trip?.destination ?? (preset ? presetDestination(preset) : undefined);
    const dialog = tripForm(trip, preset);
    const form = dialog.querySelector<HTMLFormElement>("#trip-form")!;
    const input = dialog.querySelector<HTMLInputElement>(
      "#destination-search",
    )!;
    const results = dialog.querySelector<HTMLElement>("#destination-results")!;
    let timer: ReturnType<typeof setTimeout>,
      controller: AbortController | undefined;
    const choose = (key: string) => {
      controller?.abort();
      clearTimeout(timer);
      selected = presetDestination(key);
      if (selected) {
        input.value = selected.name + ", " + selected.country;
        results.innerHTML = /* HTML */ `<p class="selected-destination">
          ${icon("check")}Destination selected
        </p>`;
        const cover = form.querySelector<HTMLInputElement>(
          `input[name="cover"][value="${key}"]`,
        );
        if (cover) cover.checked = true;
      }
    };
    dialog
      .querySelectorAll<HTMLButtonElement>("[data-city-preset]")
      .forEach((button) =>
        button.addEventListener("click", () =>
          choose(button.dataset.cityPreset!),
        ),
      );
    input.addEventListener("input", () => {
      selected = undefined;
      controller?.abort();
      clearTimeout(timer);
      const query = input.value.trim();
      results.textContent =
        query.length < 2
          ? "Type at least two characters."
          : "Searching destinations…";
      if (query.length < 2) return;
      controller = new AbortController();
      const current = controller;
      timer = setTimeout(() => {
        void searchCities(query, current.signal)
          .then((items) => {
            if (current.signal.aborted || !dialog.open || !form.isConnected)
              return;
            results.innerHTML = items.length
              ? items
                  .map(
                    (d, i) =>
                      /* HTML */ `<button
                        type="button"
                        class="city-result"
                        data-result="${i}"
                      >
                        ${icon("pin")}<span
                          ><strong>${e(d.name)}</strong
                          ><small
                            >${e(d.country)} · ${d.latitude.toFixed(2)},
                            ${d.longitude.toFixed(2)}</small
                          ></span
                        >
                      </button>`,
                  )
                  .join("")
              : "No destinations found. Try another spelling.";
            results
              .querySelectorAll<HTMLButtonElement>("[data-result]")
              .forEach((button) =>
                button.addEventListener("click", () => {
                  selected = items[Number(button.dataset.result)];
                  input.value = selected!.name + ", " + selected!.country;
                  results.innerHTML = /* HTML */ `<p
                    class="selected-destination"
                  >
                    ${icon("check")}Destination selected
                  </p>`;
                }),
              );
          })
          .catch(() => {
            if (!current.signal.aborted && dialog.open && form.isConnected)
              results.textContent =
                "Search is unavailable. Retry online or choose a suggested destination.";
          });
      }, 350);
    });
    dialog.addEventListener(
      "close",
      () => {
        controller?.abort();
        clearTimeout(timer);
      },
      { once: true },
    );
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!selected) {
        showError("Select a destination from the results or suggestions.");
        return;
      }
      const data = new FormData(form);
      const parsed = tripSchema.safeParse({
        ...trip,
        id: trip?.id ?? crypto.randomUUID(),
        name: String(data.get("name")),
        destination: selected,
        start: String(data.get("start")),
        end: String(data.get("end")),
        budget: Number(data.get("budget")),
        currency:
          data.get("currency") === null
            ? trip?.currency
            : String(data.get("currency")),
        travelers: Number(data.get("travelers")),
        cover: String(data.get("cover")),
        activities: trip?.activities ?? [],
        sample: false,
      });
      if (!parsed.success) {
        showError(
          parsed.error.issues[0]?.message ?? "Please check the trip details.",
        );
        return;
      }
      if (trip) {
        try {
          checkTripEdit(trip, parsed.data);
        } catch (error) {
          showError(
            error instanceof Error ? error.message : "Check the currency.",
          );
          return;
        }
      }
      if (
        mutate((workspace) => {
          if (trip)
            workspace.trips = workspace.trips.map((t) =>
              t.id === trip.id ? parsed.data : t,
            );
          else workspace.trips.push(parsed.data);
        })
      ) {
        closeDialog();
        selectTrip(parsed.data.id);
        notify(trip ? "Adventure updated." : "Your next chapter is ready.");
      }
    });
  }

  /** The new or edit activity dialog, with the optional map pin picker. */
  function showActivityEditor(id?: string): void {
    const trip = activeTrip(state);
    if (!trip) return;
    const existing = trip.activities.find((a) => a.id === id);
    const d = activityForm(trip, state.day, existing);
    let pickerCleanup: (() => void) | undefined;
    d.querySelector("#pick-location")!.addEventListener("click", () => {
      const container = d.querySelector<HTMLElement>("#activity-map")!;
      container.hidden = false;
      void import("../features/map")
        .then((module) => {
          if (!d.open || !container.isConnected) return;
          pickerCleanup?.();
          pickerCleanup = module.mountPicker(
            container,
            destinationForDay(
              trip,
              d.querySelector<HTMLSelectElement>('select[name="date"]')!.value,
            ),
            (lat, lng) => {
              (
                d.querySelector('input[name="latitude"]') as HTMLInputElement
              ).value = String(lat);
              (
                d.querySelector('input[name="longitude"]') as HTMLInputElement
              ).value = String(lng);
            },
            (() => {
              const lat = d.querySelector<HTMLInputElement>(
                'input[name="latitude"]',
              )!.value;
              const lng = d.querySelector<HTMLInputElement>(
                'input[name="longitude"]',
              )!.value;
              return lat.trim() &&
                lng.trim() &&
                Number.isFinite(Number(lat)) &&
                Number.isFinite(Number(lng)) &&
                Math.abs(Number(lat)) <= 90 &&
                Math.abs(Number(lng)) <= 180
                ? { latitude: Number(lat), longitude: Number(lng) }
                : existing?.place;
            })(),
          );
        })
        .catch(() =>
          showError(
            "The map is unavailable. You can enter coordinates directly.",
          ),
        );
    });
    d.addEventListener("close", () => pickerCleanup?.(), { once: true });
    d.addEventListener("dialogdispose", () => pickerCleanup?.(), {
      once: true,
    });
    d.querySelector<HTMLFormElement>("#activity-form")!.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget as HTMLFormElement);
        const parsed = activitySchema.safeParse({
          id: existing?.id ?? crypto.randomUUID(),
          title: String(data.get("title")),
          date: String(data.get("date")),
          time: String(data.get("time")),
          category: String(data.get("category")),
          cost: Number(data.get("cost")),
          notes: String(data.get("notes")),
          completed: existing?.completed ?? false,
          order:
            existing?.order ??
            orderedActivities(trip, String(data.get("date"))).length,
          place:
            String(data.get("latitude")).trim() ||
            String(data.get("longitude")).trim()
              ? {
                  latitude: String(data.get("latitude")).trim()
                    ? Number(data.get("latitude"))
                    : NaN,
                  longitude: String(data.get("longitude")).trim()
                    ? Number(data.get("longitude"))
                    : NaN,
                  label: String(data.get("placeLabel")),
                }
              : undefined,
        });
        if (!parsed.success) {
          showError(
            parsed.error.issues[0]?.message ?? "Check the activity details.",
          );
          return;
        }
        if (
          updateTrip((t) => {
            Object.assign(t, saveActivity(t, parsed.data));
          })
        ) {
          closeDialog();
          state.day = parsed.data.date;
          render();
          notify(
            existing ? "Plan updated." : "A new memory on your itinerary.",
          );
        }
      },
    );
    d.querySelector("#remove-activity")?.addEventListener("click", () => {
      if (!existing) return;
      if (
        updateTrip((t) => {
          t.activities = t.activities.filter((a) => a.id !== existing.id);
        })
      ) {
        closeDialog();
        render();
        notify("Activity removed.", {
          label: "Undo",
          run: () => {
            if (
              mutate((workspace) => {
                const original = workspace.trips.find((t) => t.id === trip.id);
                if (original) original.activities.push(existing);
              })
            )
              render();
          },
        });
      }
    });
  }

  /** The profile dialog: saves preferences and wires account switching, sign-out, and reset. */
  function showProfile(): void {
    const d = profileForm(state.workspace.profile);
    d.querySelector<HTMLFormElement>("#profile-form")!.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget as HTMLFormElement);
        const parsed = profileSchema.safeParse({
          name: String(data.get("name")).trim() || "Traveler",
          homeCurrency: String(data.get("homeCurrency")),
          theme: String(data.get("theme")),
        });
        if (!parsed.success) {
          showError("Please check your preferences.");
          return;
        }
        if (
          mutate((w) => {
            w.profile = parsed.data;
          })
        ) {
          applyTheme(parsed.data.theme);
          closeDialog();
          render();
          notify("Your preferences are saved.");
        }
      },
    );
    d.querySelector("#reset-local")!.addEventListener("click", resetLocal);
    d.querySelector("#account-switch")!.addEventListener("click", () =>
      showAccountDialog(activateIdentity),
    );
    d.querySelector("#account-logout")!.addEventListener("click", () => {
      try {
        signOut();
      } catch {
        /* Do not keep the current workspace visible if session storage fails. */
      }
      requireEntry();
    });
  }

  /** After confirmation, empties this owner's workspace and deletes their covers. */
  function resetLocal(): void {
    confirmDialog(
      "Reset this local workspace?",
      "This removes your locally saved trips and preferences from this browser. Export a backup first if you want to keep them. Other projects are not affected.",
      "Reset local workspace",
      () => {
        try {
          if (externalChange) {
            notify(
              "Reload before resetting a workspace that changed in another tab.",
            );
            return;
          }
          const empty: Workspace = {
            version: 1,
            trips: [],
            profile: { name: "Traveler", homeCurrency: "ILS", theme: "system" },
          };
          saveWorkspace(storage, empty);
          contextGeneration++;
          blocked = false;
          externalChange = false;
          state.workspace = empty;
          state.active = "";
          state.view = "trips";
          state.storageError = "";
          applyTheme("system");
          weatherGeneration++;
          render();
          const owner = identity.id;
          void deleteOwnerPhotos(owner).catch(() =>
            notify(
              "Workspace reset. Photo storage could not be cleared; browser site-data settings can remove it.",
            ),
          );
          notify("Local workspace reset.");
        } catch {
          notify("This browser is not allowing storage changes.");
        }
      },
      true,
    );
  }

  /** The trip options dialog: duplicate, calendar, print, archive, and delete. */
  function tripOptions(): void {
    const trip = activeTrip(state);
    if (!trip) return;
    const d = openDialog(
      "A little housekeeping.",
      "YOUR ADVENTURE, YOUR WAY",
      /* HTML */ `<div class="options-list">
        <button data-option="duplicate">
          ${icon("copy")}Duplicate adventure<span
            >A fresh copy of every plan</span
          ></button
        ><button data-option="calendar">
          ${icon("calendar")}Export to calendar<span
            >Download your activities as an .ics file</span
          ></button
        ><button data-option="print">
          ${icon("download")}Print itinerary / save PDF<span
            >A clean copy for the road</span
          ></button
        ><button data-option="archive">
          ${icon("archive")}${trip.archived ? "Restore adventure" : "Archive adventure"}<span
            >Keep the memories without the clutter</span
          ></button
        ><button data-option="delete" class="text-danger">
          ${icon("trash")}Delete adventure<span
            >Remove this trip from your workspace</span
          >
        </button>
      </div>`,
    );
    d.querySelectorAll<HTMLButtonElement>("[data-option]").forEach((button) =>
      button.addEventListener("click", () => {
        const option = button.dataset.option;
        closeDialog();
        if (option === "duplicate") {
          const copy = cloneTrip(trip);
          if (
            mutate((w) => {
              w.trips.push(copy);
            })
          ) {
            selectTrip(copy.id);
            notify("Adventure duplicated.");
          }
        } else if (option === "calendar") exportCalendar();
        else if (option === "print") {
          state.tab = "itinerary";
          render();
          window.print();
        } else if (option === "archive") {
          if (
            updateTrip((t) => {
              t.archived = !t.archived;
            })
          ) {
            state.view = trip.archived ? "trips" : "archive";
            render();
            notify(
              trip.archived ? "Adventure restored." : "Adventure archived.",
            );
          }
        } else if (option === "delete")
          confirmDialog(
            "Delete this adventure?",
            `“${trip.name}” and its activities will be removed from this browser. You can undo immediately after deleting.`,
            "Delete adventure",
            () => {
              if (
                mutate((w) => {
                  w.trips = w.trips.filter((t) => t.id !== trip.id);
                })
              ) {
                state.active =
                  state.workspace.trips.find((t) => !t.archived)?.id ?? "";
                state.view = "trips";
                weatherGeneration++;
                render();
                notify("Adventure deleted.", {
                  label: "Undo",
                  run: () => {
                    if (
                      mutate((w) => {
                        w.trips.push(trip);
                      })
                    )
                      selectTrip(trip.id);
                  },
                });
              }
            },
            true,
          );
      }),
    );
  }

  // --- Events ---
  root.addEventListener("click", (event) => {
    const target = (event.target as Element).closest<HTMLElement>(
      "[data-action]",
    );
    if (!target) return;
    if (!sessionChosen) {
      event.preventDefault();
      if (target.dataset.action === "entry")
        showAccountDialog(activateIdentity, false, true);
      return;
    }
    event.preventDefault();
    const name = target.dataset.action;
    const act = () => {
      if (tools.handle(name, target)) return;
      if (name === "select-trip") selectTrip(target.dataset.id!);
      else if (["trips", "discover", "archive"].includes(name ?? "")) {
        state.view = name as View;
        state.filter = "";
        state.mobileMenu = false;
        render();
      } else if (name === "new-trip") showTripEditor();
      else if (name === "preset") showTripEditor(target.dataset.key);
      else if (name === "edit-trip") showTripEditor(undefined, true);
      else if (name === "add-activity") showActivityEditor();
      else if (name === "edit-activity") showActivityEditor(target.dataset.id);
      else if (name === "day") {
        state.day = target.dataset.day!;
        render(`[data-day="${state.day}"]`);
        void loadWeather();
      } else if (name === "tab") {
        state.tab = target.dataset.tab as Tab;
        render(`#tab-${state.tab}`);
      } else if (name === "theme") {
        const theme =
          document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        if (
          mutate((w) => {
            w.profile.theme = theme;
          })
        ) {
          applyTheme(theme);
          render('[data-action="theme"]');
        }
      } else if (name === "menu") {
        state.mobileMenu = !state.mobileMenu;
        render(state.mobileMenu ? "#sidebar .brand" : ".mobile-menu");
      } else if (name === "profile") showProfile();
      else if (name === "export") exportBackup();
      else if (name === "import") fileInput.click();
      else if (name === "refresh-weather") void loadWeather(true);
      else if (name === "trip-options") tripOptions();
      else if (name === "complete-activity") {
        if (
          updateTrip((t) => {
            const a = t.activities.find((a) => a.id === target.dataset.id);
            if (a) a.completed = !a.completed;
          })
        )
          render(
            `[data-action="complete-activity"][data-id="${CSS.escape(target.dataset.id!)}"]`,
          );
      } else if (name === "remove-packing") {
        if (
          updateTrip((t) => {
            t.packing = t.packing.filter((p) => p.id !== target.dataset.id);
          })
        )
          render();
      } else if (name === "packing-defaults") {
        const basics = [
          "Passport & travel documents",
          "Comfortable walking shoes",
          "Phone charger & adapter",
          "Personal medication",
          "A light jacket",
          "Reusable water bottle",
        ];
        if (
          updateTrip((t) => {
            for (const title of basics)
              if (
                !t.packing.some(
                  (p) => p.title.toLowerCase() === title.toLowerCase(),
                )
              )
                t.packing.push({
                  id: crypto.randomUUID(),
                  title,
                  packed: false,
                });
          })
        )
          render();
      } else if (name === "recover") {
        openDialog(
          "Keep your plans safe.",
          "LOCAL DATA RECOVERY",
          /* HTML */ `<p class="dialog-copy">${e(state.storageError)}</p>
            <div class="dialog-footer">
              <button class="button outline" id="recovery-export">
                Export current workspace</button
              ><button class="button danger" id="recovery-reset">
                Reset local workspace
              </button>
            </div>`,
        );
        document
          .querySelector("#recovery-export")!
          .addEventListener("click", exportBackup);
        document
          .querySelector("#recovery-reset")!
          .addEventListener("click", resetLocal);
      } else if (name === "install") void installApp();
      else if (name === "about") showAbout();
    };
    safeNavigate(act);
  });

  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.packing) {
      if (
        updateTrip((t) => {
          const p = t.packing.find((p) => p.id === input.dataset.packing);
          if (p) p.packed = input.checked;
        })
      )
        render(`input[data-packing="${CSS.escape(input.dataset.packing)}"]`);
    }
  });

  root.addEventListener("input", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.id === "trip-notes") notesDirty = true;
    if (input.id === "trip-filter") {
      const cursor = input.selectionStart;
      state.filter = input.value;
      render("#trip-filter");
      const field = root.querySelector<HTMLInputElement>("#trip-filter");
      if (cursor !== null) field?.setSelectionRange(cursor, cursor);
    }
  });

  root.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement;
    if (state.mobileMenu) {
      if (event.key === "Escape") {
        event.preventDefault();
        state.mobileMenu = false;
        render(".mobile-menu");
        return;
      }
      if (event.key === "Tab") {
        const items = [
          ...root.querySelectorAll<HTMLElement>(
            "#sidebar a[href],#sidebar button",
          ),
        ].filter((el) => el.getClientRects().length > 0);
        const first = items[0],
          last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
        return;
      }
    }
    if (
      target.matches('[role="tab"]') &&
      ["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)
    ) {
      event.preventDefault();
      safeNavigate(() => {
        const tabs = [
          "itinerary",
          "map",
          "budget",
          "packing",
          "notes",
        ] as const;
        const current = tabs.indexOf(state.tab);
        state.tab =
          event.key === "Home"
            ? "itinerary"
            : event.key === "End"
              ? "notes"
              : tabs[(current + (event.key === "ArrowRight" ? 1 : 4)) % 5]!;
        render(`#tab-${state.tab}`);
      });
    }
  });

  root.addEventListener("submit", (event) => {
    const form = event.target as HTMLFormElement;
    if (!["packing-form", "notes-form", "convert-form"].includes(form.id))
      return;
    event.preventDefault();
    const data = new FormData(form);
    if (form.id === "packing-form") {
      const title = String(data.get("title")).trim();
      if (
        title &&
        updateTrip((t) => {
          t.packing.push({ id: crypto.randomUUID(), title, packed: false });
        })
      )
        render("#packing-title");
    } else if (form.id === "notes-form") {
      if (
        updateTrip((t) => {
          t.notes = String(data.get("notes"));
        })
      ) {
        notesDirty = false;
        notify("Notes saved.");
      }
    } else void convert(form, data);
  });

  // --- Currency converter ---
  /** Converts an amount with the reference rate. A newer conversion wins over an older one. */
  async function convert(form: HTMLFormElement, data: FormData): Promise<void> {
    const generation = ++conversionGeneration;
    const result = root.querySelector<HTMLElement>("#convert-result")!;
    const button = form.querySelector<HTMLButtonElement>("button")!;
    button.disabled = true;
    result.textContent = "Checking reference rates…";
    const amount = Number(data.get("amount")),
      from = String(data.get("from")),
      to = String(data.get("to"));
    try {
      const rate = await fetchExchange(from, to);
      if (generation !== conversionGeneration || !result.isConnected) return;
      result.innerHTML = /* HTML */ `<strong
          >${e(money(amount, from))} =
          ${e(money(amount * rate.data.rate, to))}</strong
        ><small
          >Rate dated
          ${e(rate.data.date)}${rate.cached ? " · Saved " + e(timestamp(rate.fetchedAt)) : ""}</small
        >`;
    } catch {
      if (result.isConnected)
        result.textContent =
          "This rate is unavailable. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  }

  fileInput.addEventListener("change", () => {
    void (async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const importContext = contextGeneration;
      try {
        if (file.size > 30000000)
          throw new Error("Choose a backup smaller than 30 MB.");
        const text = await file.text();
        if (importContext !== contextGeneration)
          throw new Error("The workspace changed. Choose the backup again.");
        const trips = parseBackup(text);
        if (!trips.length) throw new Error("This backup contains no trips.");
        if (state.workspace.trips.length + trips.length > 200)
          throw new Error(
            "Import would exceed the limit of 200 trips. Remove or export some trips first.",
          );
        const payload = JSON.parse(text) as { photos?: unknown };
        const photos = z
          .array(photoBackupSchema)
          .max(200)
          .parse(payload.photos ?? []);
        if (new Set(photos.map((p) => p.id)).size !== photos.length)
          throw new Error("This backup contains duplicate photo identifiers.");
        const photoIds = new Map(
          photos.map((p) => [p.id, crypto.randomUUID()]),
        );
        const copies = trips.map((t) => {
          const copy = cloneTrip(t);
          copy.name = t.name;
          if (t.coverPhoto && photoIds.has(t.coverPhoto))
            copy.coverPhoto = photoIds.get(t.coverPhoto)!;
          else delete copy.coverPhoto;
          return copy;
        });
        confirmDialog(
          "Bring these adventures along?",
          `Import ${copies.length} trips? They will be added as separate copies; your current trips and preferences will be preserved.`,
          "Import trips",
          () => {
            const owner = identity.id;
            void (async () => {
              const added: string[] = [];
              try {
                for (const photo of photos) {
                  const id = photoIds.get(photo.id)!;
                  await importPhoto(owner, id, photo.data);
                  added.push(id);
                }
                if (
                  owner !== identity.id ||
                  importContext !== contextGeneration
                )
                  throw new Error(
                    "The active account changed. Retry the import.",
                  );
                if (
                  !mutate((w) => {
                    w.trips.push(...copies);
                  })
                )
                  throw new Error("Workspace could not be saved.");
                if (copies[0]) selectTrip(copies[0].id);
                else render();
                notify(
                  `${copies.length} adventures and their photos imported.`,
                );
              } catch (error) {
                await Promise.all(
                  added.map((id) => deletePhoto(owner, id).catch(() => {})),
                );
                notify(
                  error instanceof Error
                    ? error.message
                    : "Import failed. Current trips were preserved.",
                );
              }
            })();
          },
        );
      } catch (error) {
        notify(
          error instanceof z.ZodError
            ? "This backup contains invalid trip data. Nothing was changed."
            : error instanceof Error
              ? error.message
              : "Could not import this file.",
        );
      } finally {
        fileInput.value = "";
      }
    })();
  });

  // --- About ---
  /** The About dialog: data and privacy, sources, and photo credits. */
  function showAbout(): void {
    openDialog(
      "Made for the journey.",
      "TRIPQUEST · VERSION 1.0.0",
      /* HTML */ `<div class="about-content">
        <img
          src="${asset("")}brand/logo.svg"
          width="245"
          height="55"
          alt="TripQuest"
        />
        <p>
          A portfolio demonstration built by
          <a
            class="footer-credit"
            href="https://nm-dev.com"
            target="_blank"
            rel="noopener noreferrer"
            >${icon("code")}&nbsp;NM Dev</a
          >
          with Vite and TypeScript.
        </p>
        <h3>Your data, your device</h3>
        <p>
          Accounts and passwords are local demonstrations stored in this
          browser. There is no online identity verification, analytics or cloud
          sync. Your itinerary, notes, and profile stay here. Destination
          searches and coordinates go to Open-Meteo; currency pairs go to
          Frankfurter. Opening a map requests tiles from OpenStreetMap and
          exposes the viewed map area to that provider. Export a backup before
          moving devices.
        </p>
        <h3>Data & photography</h3>
        <p>
          Weather and geocoding by
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer"
            >Open-Meteo</a
          >; location data from
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer"
            >GeoNames</a
          >. Reference exchange rates by
          <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer"
            >Frankfurter</a
          >. Forecasts are estimates; rates may differ from your bank.
        </p>
        <p>
          Destination and regional inspiration photos from Unsplash. Each cover
          is decorative inspiration; it is not a verified photograph of your
          exact itinerary.
          <a
            href="${asset("image-sources.json")}"
            target="_blank"
            rel="noreferrer"
            >View image sources</a
          >.
        </p>
        <h3>Offline, with context</h3>
        <p>
          After the app has loaded and its service worker is ready, saved trips
          can be opened and edited offline. Weather and rates need a connection
          for fresh information. Saved responses show their retrieval time.
        </p>
        <h3>Install on your device</h3>
        <p>
          Chrome and Edge: use Install app when available. On iPhone or iPad:
          open in Safari, tap Share, then Add to Home Screen. Availability
          depends on your browser.
        </p>
      </div>`,
    );
  }

  window.addEventListener("online", () => {
    state.online = true;
    if (!notesDirty) render();
    void loadWeather();
  });

  window.addEventListener("offline", () => {
    state.online = false;
    if (!notesDirty) render();
    notify("You’re offline. Saved trips are still here.");
  });

  window.addEventListener("beforeunload", (event) => {
    if (notesDirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  window.addEventListener("focus", () => {
    if (
      sessionChosen &&
      !identity.guest &&
      currentIdentity()?.id !== identity.id
    )
      requireEntry();
  });

  window.addEventListener("storage", (event) => {
    if (event.key === workspaceKey(identity.id) || event.key === null) {
      externalChange = true;
      notify(
        "Your workspace changed in another tab. Reload before editing to protect the latest version.",
      );
    }
  });

  // --- Accounts ---
  /** Returns to the entry screen when the session ends or changes in another tab. */
  function requireEntry(): void {
    closeDialog();
    contextGeneration++;
    sessionChosen = false;
    weatherGeneration++;
    conversionGeneration++;
    clearTimeout(toastTimer);
    toastAction = undefined;
    document.querySelector("#toast")?.classList.remove("visible");
    notesDirty = false;
    render();
    showAccountDialog(activateIdentity, false, true);
  }

  /** Switches to an identity's own workspace and resets the screen state. */
  function activateIdentity(next: Identity): void {
    closeDialog();
    tools.dispose();
    weatherGeneration++;
    conversionGeneration++;
    clearTimeout(toastTimer);
    document.querySelector("#toast")?.classList.remove("visible");
    toastAction = undefined;
    contextGeneration++;
    sessionChosen = true;
    identity = next;
    storage = scopedStorage(next.id);
    let existing: string | null = null;
    try {
      existing = storage.getItem(STORAGE_KEY);
    } catch {
      /* loadWorkspace reports unavailable storage. */
    }
    const loaded = loadWorkspace(storage, createSampleTrip(todayLocal()));
    if (existing === null && !loaded.blocked && !next.guest) {
      loaded.workspace.trips = [];
      loaded.workspace.profile.name = next.name;
    }
    state.workspace = loaded.workspace;
    state.accountLabel = next.guest ? "Guest workspace" : next.email;
    state.active = state.workspace.trips[0]?.id ?? "";
    state.day = "";
    state.tab = "itinerary";
    state.view = state.active ? "planner" : "trips";
    state.weather = null;
    state.weatherLoading = false;
    state.weatherError = "";
    state.storageError = loaded.error ?? "";
    state.mobileMenu = false;
    blocked = loaded.blocked;
    externalChange = false;
    notesDirty = false;
    if (!blocked)
      try {
        saveWorkspace(storage, state.workspace);
      } catch {
        state.storageError = "This browser could not save the workspace.";
      }
    applyTheme(state.workspace.profile.theme);
    render();
    void loadWeather();
  }

  // --- Drag and drop ---
  let draggedId = "";
  root.addEventListener("dragstart", (event) => {
    const card = (event.target as Element).closest<HTMLElement>(
      "[data-activity-id]",
    );
    if (card && event.dataTransfer) {
      draggedId = card.dataset.activityId!;
      event.dataTransfer.setData("text/plain", draggedId);
      event.dataTransfer.effectAllowed = "move";
      card.classList.add("dragging");
    }
  });

  root.addEventListener("dragover", (event) => {
    if (
      draggedId &&
      (event.target as Element).closest("[data-day],[data-activity-id]")
    )
      event.preventDefault();
  });

  root.addEventListener("drop", (event) => {
    const target = (event.target as Element).closest<HTMLElement>(
      "[data-day],[data-activity-id]",
    );
    if (!draggedId || !target) return;
    event.preventDefault();
    const id = draggedId;
    draggedId = "";
    tools.drop(id, target.dataset.day ?? state.day, target.dataset.activityId);
  });

  root.addEventListener("dragend", () => {
    draggedId = "";
    root
      .querySelectorAll(".dragging")
      .forEach((el) => el.classList.remove("dragging"));
  });

  // --- Start ---
  /** Restores the view, trip, day, and tab from the URL fragment. */
  function readRoute(): void {
    const params = new URLSearchParams(location.hash.slice(1));
    const view = params.get("view");
    if (view && ["planner", "trips", "discover", "archive"].includes(view))
      state.view = view as View;
    if (state.workspace.trips.some((t) => t.id === params.get("trip")))
      state.active = params.get("trip")!;
    state.day = params.get("day") ?? "";
    const tab = params.get("tab") ?? params.get("view");
    if (tab && ["itinerary", "map", "budget", "packing", "notes"].includes(tab))
      state.tab = tab as Tab;
  }

  matchMedia("(max-width:760px)").addEventListener("change", () => {
    const draft = root.querySelector<HTMLTextAreaElement>("#trip-notes")?.value;
    const dirty = notesDirty;
    state.mobileMenu = false;
    render();
    const field = root.querySelector<HTMLTextAreaElement>("#trip-notes");
    if (field && draft !== undefined) field.value = draft;
    notesDirty = dirty;
  });

  readRoute();
  setupDialog();
  applyTheme(state.workspace.profile.theme);
  render();
  if (sessionChosen && !blocked) {
    try {
      saveWorkspace(storage, state.workspace);
    } catch {
      state.storageError =
        "Local storage is unavailable. Export a backup to keep your plans.";
      render();
    }
  }

  void loadWeather();
  setupPWA(notify);
  if (!savedIdentity) showAccountDialog(activateIdentity, false, true);
}
