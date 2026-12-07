/**
 * TripQuest: dialogs.
 *
 * Native <dialog> helpers with focus return, plus the trip, activity, and profile forms.
 */

import {
  currencies,
  hasRecordedAmounts,
  categoryLabels,
  categories,
  tripDays,
  dateAfter,
  type Trip,
  type Profile,
  type Activity,
} from "../core/models";
import { destinations, coverFor, type CoverKey } from "../core/destinations";
import { asset, escapeHTML as e, todayLocal, prettyDate } from "./format";
import { icon } from "./icons";
import { currencyOptions } from "./views";

// --- Dialog helpers ---
let returnFocus: HTMLElement | null = null;

let backdropStarted = false;

/**
 * Fills the shared <dialog> with a title, eyebrow, and body and opens it. Focus returns to the
 * opener on close.
 */
export function openDialog(
  title: string,
  subtitle: string,
  content: string,
  wide = false,
  options: { dismissible?: boolean } = {},
): HTMLDialogElement {
  const dialog = document.querySelector<HTMLDialogElement>("#dialog")!;
  returnFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  dialog.dispatchEvent(new Event("dialogdispose"));
  backdropStarted = false;
  dialog.classList.toggle("dialog-wide", wide);
  dialog.dataset.dismissible = String(options.dismissible !== false);
  dialog.setAttribute(
    "closedby",
    options.dismissible === false ? "none" : "closerequest",
  );
  dialog.innerHTML = /* HTML */ `<div class="dialog-heading">
      <div>
        <span class="eyebrow">${subtitle}</span>
        <h2 id="dialog-title">${title}</h2>
      </div>
      ${options.dismissible === false ? "" : /* HTML */ `<button class="icon-button" type="button" data-close aria-label="Close dialog">${icon("x")}</button>`}
    </div>
    ${content}`;
  dialog
    .querySelectorAll("[data-close]")
    .forEach((b) => b.addEventListener("click", () => dialog.close()));
  if (!dialog.open) dialog.showModal();
  return dialog;
}

/**
 * Wires the shared dialog once: Escape and backdrop clicks close it unless it is marked as
 * required, and focus returns to the opener.
 */
export function setupDialog(): void {
  const dialog = document.querySelector<HTMLDialogElement>("#dialog")!;
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && dialog.dataset.dismissible === "false") {
      event.preventDefault();
      event.stopPropagation();
    }
  });

  dialog.addEventListener("cancel", (event) => {
    if (dialog.dataset.dismissible === "false") event.preventDefault();
  });

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    if (dialog.dataset.dismissible === "false") {
      dialog.showModal();
      return;
    }
    dialog.innerHTML = "";
    if (returnFocus?.isConnected) returnFocus.focus();
    else document.querySelector<HTMLElement>("#main")?.focus();
  });

  dialog.addEventListener("pointerdown", (e) => {
    const rect = dialog.getBoundingClientRect();
    backdropStarted =
      e.target === dialog &&
      (e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom);
  });

  dialog.addEventListener("click", (e) => {
    const startedOutside = backdropStarted;
    backdropStarted = false;
    if (
      startedOutside &&
      e.target === dialog &&
      dialog.dataset.dismissible !== "false"
    ) {
      const rect = dialog.getBoundingClientRect();
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      )
        dialog.close();
    }
  });
}

/** Closes the shared dialog. */
export function closeDialog(): void {
  const dialog = document.querySelector<HTMLDialogElement>("#dialog");
  if (dialog) {
    dialog.dataset.dismissible = "true";
    dialog.close();
  }
}

/** Shows a form error inside the open dialog and announces it to screen readers. */
export function showError(message: string): void {
  const target = document.querySelector<HTMLElement>("#form-error");
  if (target) {
    target.textContent = message;
    target.focus();
  }
}

/** Asks the user to confirm an action and runs `onConfirm` only if they do. */
export function confirmDialog(
  title: string,
  copy: string,
  label: string,
  onConfirm: () => void,
  danger = false,
): void {
  const d = openDialog(
    title,
    "A QUICK CHECK",
    /* HTML */ `<p class="dialog-copy">${e(copy)}</p>
      <div class="dialog-footer">
        <button class="button outline" data-close>Cancel</button
        ><button
          class="button ${danger ? "danger" : "primary"}"
          id="confirm-action"
        >
          ${e(label)}
        </button>
      </div>`,
  );
  d.querySelector("#confirm-action")!.addEventListener("click", () => {
    closeDialog();
    onConfirm();
  });
}

// --- Forms ---
/**
 * The new or edit trip form: destination search and presets, dates, travelers, currency, budget,
 * and cover.
 */
export function tripForm(trip?: Trip, preset?: string): HTMLDialogElement {
  const key = (trip ? coverFor(trip).key : (preset ?? "lisbon")) as CoverKey;
  const d = destinations.find((d) => d.key === preset);
  const name = trip?.name ?? "";
  const today = todayLocal();
  const start = trip?.start ?? dateAfter(today, 3),
    end = trip?.end ?? dateAfter(today, 6);
  const destination = trip?.destination;
  return openDialog(
    trip ? "Shape your adventure" : "Where will your story go?",
    "MAKE ROOM FOR SOMETHING GOOD",
    /* HTML */ `<form id="trip-form">
      <div class="form-columns">
        <label
          >Trip name<input
            name="name"
            autocomplete="off"
            maxlength="100"
            required
            value="${e(name)}"
            placeholder="A long weekend, a big adventure…" /></label
        ><label
          >Travelers<input
            name="travelers"
            type="number"
            min="1"
            max="50"
            value="${trip?.travelers ?? 1}"
            required
        /></label>
      </div>
      <label
        >Destination
        <div class="input-with-icon">
          ${icon("search")}<input
            id="destination-search"
            autocomplete="off"
            placeholder="Search a city, e.g. Tokyo"
            value="${e(destination ? destination.name + ", " + destination.country : d ? d.label + ", " + d.country : "")}"
            required
            aria-describedby="destination-hint"
          />
        </div>
        <small id="destination-hint"
          >Search and select a result, or choose a suggested destination.</small
        ></label
      >
      <div id="destination-results" aria-live="polite"></div>
      <div class="preset-chips">
        ${destinations
          .slice(0, 6)
          .map(
            (d) =>
              /* HTML */ `<button
                type="button"
                data-city-preset="${d.key}"
                class="chip ${preset === d.key ? "selected" : ""}"
              >
                ${d.label}
              </button>`,
          )
          .join("")}
      </div>
      <p class="form-hint">
        Separate trips are independent plans and may share dates. Use Manage
        route for additional cities inside one trip.
      </p>
      <div class="form-columns">
        <label
          >Departure<input
            name="start"
            type="date"
            value="${start}"
            required /></label
        ><label
          >Return<input name="end" type="date" value="${end}" required
        /></label>
      </div>
      <div class="form-columns">
        <label
          >Total budget<input
            name="budget"
            type="number"
            min="0"
            max="100000000"
            step="0.01"
            value="${trip?.budget ?? 1000}"
            required /></label
        ><label
          >Trip currency<select
            name="currency"
            ${trip && hasRecordedAmounts(trip) ? "disabled" : ""}
          >
            ${currencyOptions(trip?.currency ?? "EUR")}
          </select></label
        >
      </div>
      ${trip && hasRecordedAmounts(trip) ? '<p class="form-hint">Currency is locked because estimates or paid expenses have been recorded. This prevents relabeling money without converting it.</p>' : ""}
      <fieldset class="cover-field">
        <legend>Make it yours <span>Choose a cover</span></legend>
        <div class="cover-choices">
          ${destinations.map((d) => /* HTML */ `<label class="cover-choice" title="${e(d.credit)}"><input type="radio" name="cover" value="${d.key}" ${key === d.key ? "checked" : ""} /><img src="${asset("")}destinations/${d.key}-160.webp" alt="${e(d.credit)}" width="140" height="90" loading="lazy" /><span>${d.key === "alps" ? "Mountains" : d.key === "bali" ? "Bali" : d.label}</span></label>`).join("")}
        </div>
      </fieldset>
      <p id="form-error" class="form-error" role="alert" tabindex="-1"></p>
      <div class="dialog-footer">
        <span>${icon("shield")}Only on this device</span
        ><button class="button primary" type="submit">
          ${trip ? "Save changes" : "Create adventure"}
        </button>
      </div>
    </form>`,
    true,
  );
}

/** The activity form: day, time, category, cost, notes, and an optional map location. */
export function activityForm(
  trip: Trip,
  day: string,
  activity?: Activity,
): HTMLDialogElement {
  return openDialog(
    activity ? "Edit your plan" : "Add a little adventure",
    "THE MOMENTS THAT MAKE A TRIP",
    /* HTML */ `<form id="activity-form">
      <label
        >What’s the plan?<input
          name="title"
          maxlength="100"
          value="${e(activity?.title ?? "")}"
          required
          placeholder="A museum, a market, a happy detour…"
      /></label>
      <div class="form-columns">
        <label
          >Day<select name="date">
            ${tripDays(trip.start, trip.end)
              .map(
                (d) =>
                  /* HTML */ `<option
                    value="${d}"
                    ${d === (activity?.date ?? day) ? "selected" : ""}
                  >
                    ${prettyDate(d, { weekday: "short", month: "short", day: "numeric" })}
                  </option>`,
              )
              .join("")}
          </select></label
        ><label
          >Time<input
            type="time"
            name="time"
            value="${activity?.time ?? "10:00"}"
            required
        /></label>
      </div>
      <div class="form-columns">
        <label
          >Category<select name="category">
            ${categories.map((c) => /* HTML */ `<option value="${c}" ${c === (activity?.category ?? "explore") ? "selected" : ""}>${categoryLabels[c]}</option>`).join("")}
          </select></label
        ><label
          >Estimated cost (${trip.currency})<input
            name="cost"
            type="number"
            min="0"
            max="100000000"
            step="0.01"
            value="${activity?.cost ?? 0}"
            required
        /></label>
      </div>
      <fieldset class="location-field">
        <legend>Activity location (optional)</legend>
        <p class="form-hint">
          Enter coordinates or choose a point on the map. We never guess a venue
          location.
        </p>
        <label
          >Place label<input
            name="placeLabel"
            maxlength="150"
            value="${e(activity?.place?.label ?? "")}"
            placeholder="Venue or street name"
        /></label>
        <div class="form-columns">
          <label
            >Latitude<input
              name="latitude"
              type="number"
              step="any"
              min="-90"
              max="90"
              value="${activity?.place?.latitude ?? ""}" /></label
          ><label
            >Longitude<input
              name="longitude"
              type="number"
              step="any"
              min="-180"
              max="180"
              value="${activity?.place?.longitude ?? ""}"
          /></label>
        </div>
        <button type="button" class="button outline" id="pick-location">
          Choose on map
        </button>
        <div id="activity-map" hidden></div>
        <p data-map-status class="form-hint"></p>
      </fieldset>
      <label
        >Notes<textarea
          name="notes"
          rows="3"
          maxlength="1000"
          placeholder="The little details worth remembering…"
        >
${e(activity?.notes ?? "")}</textarea>
      </label>
      <p id="form-error" class="form-error" role="alert" tabindex="-1"></p>
      <div class="dialog-footer">
        ${activity ? '<button class="button text-danger" type="button" id="remove-activity">Remove activity</button>' : "<span>Leave a little room to wander.</span>"}<button
          class="button primary"
          type="submit"
        >
          ${activity ? "Save changes" : "Add activity"}
        </button>
      </div>
    </form>`,
  );
}

/**
 * The profile form: name, home currency, theme, account switching and sign-out, and the local
 * reset.
 */
export function profileForm(profile: Profile): HTMLDialogElement {
  return openDialog(
    "Your little corner of the world.",
    "LOCAL PROFILE & PREFERENCES",
    /* HTML */ `<div class="profile-explanation">
        ${icon("shield")}
        <p>
          Your account and preferences are local to this browser. There is no
          server or cross-device sync.
        </p>
      </div>
      <form id="profile-form">
        <label
          >What should we call you?<input
            name="name"
            autocomplete="nickname"
            maxlength="50"
            value="${e(profile.name)}"
            placeholder="Traveler" /></label
        ><label
          >Home currency<select name="homeCurrency">
            ${currencies.map((c) => /* HTML */ `<option ${c === profile.homeCurrency ? "selected" : ""}>${c}</option>`).join("")}
          </select></label
        >
        <fieldset class="theme-field">
          <legend>Make yourself comfortable</legend>
          <div class="theme-choices">
            ${[
              ["light", "sun", "Light"],
              ["dark", "moon", "Dark"],
              ["system", "settings", "System"],
            ]
              .map(
                ([value, i, label]) =>
                  /* HTML */ `<label
                    ><input
                      name="theme"
                      type="radio"
                      value="${value}"
                      ${profile.theme === value ? "checked" : ""}
                    /><span>${icon(i!)}${label}</span></label
                  >`,
              )
              .join("")}
          </div>
        </fieldset>
        <p id="form-error" class="form-error" role="alert" tabindex="-1"></p>
        <div class="dialog-footer">
          <div class="profile-actions">
            <button type="button" class="text-button" id="account-switch">
              Switch account</button
            ><button type="button" class="text-button" id="account-logout">
              Sign out</button
            ><button
              type="button"
              class="text-button text-danger"
              id="reset-local"
            >
              Reset this workspace
            </button>
          </div>
          <button class="button primary" type="submit">Save preferences</button>
        </div>
      </form>`,
  );
}
