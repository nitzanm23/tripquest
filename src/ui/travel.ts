/**
 * TripQuest: travel views.
 *
 * Markup for routes, expenses, activity ordering controls, and the map tab.
 */

import {
  actualSpending,
  categoryLabels,
  orderedActivities,
  tripDays,
  type Trip,
} from "../core/models";
import { escapeHTML as e, money, prettyDate } from "./format";
import { icon } from "./icons";

// --- Expenses ---
/** The paid-expense list with totals, per-person split, and the gap to the plan. */
export function expenseView(t: Trip): string {
  const actual = actualSpending(t);
  return /* HTML */ `<section class="expense-ledger">
    <div class="section-heading panel-section">
      <div>
        <h3>What you actually spent.</h3>
        <p>
          Record paid expenses in ${t.currency}. These are separate from
          activity estimates.
        </p>
      </div>
      <button class="button primary" data-action="add-expense">
        ${icon("plus")}Add expense
      </button>
    </div>
    <div class="budget-summary actual-summary">
      <div>
        <span>Actual spending</span
        ><strong>${money(actual, t.currency)}</strong>
      </div>
      <div>
        <span>${actual > t.budget ? "Over budget" : "Actual budget left"}</span
        ><strong class="${actual > t.budget ? "over-text" : ""}"
          >${money(Math.abs(t.budget - actual), t.currency)}</strong
        >
      </div>
    </div>
    <p class="muted">
      ${money(actual / t.travelers, t.currency)} per traveler if split equally.
      Payer labels are for reference, not a debt settlement.
    </p>
    <div class="expense-records">
      ${
        [...t.expenses]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map(
            (ex) =>
              /* HTML */ `<button
                data-action="edit-expense"
                data-id="${e(ex.id)}"
              >
                <span>${icon("wallet")}</span>
                <div>
                  <strong>${e(ex.title)}</strong
                  ><small
                    >${prettyDate(ex.date)} ·
                    ${categoryLabels[ex.category]}${ex.paidBy ? " · Paid by " + e(ex.paidBy) : ""}</small
                  >
                </div>
                <strong>${money(ex.amount, t.currency)}</strong>
              </button>`,
          )
          .join("") ||
        '<div class="empty-state"><h3>No paid expenses yet.</h3><p>Add expenses as you go to compare your plans with reality.</p></div>'
      }
    </div>
  </section>`;
}

// --- Routes ---
/** The route line shown on each day: which city the traveler is in. */
export function routeSummary(t: Trip, day: string): string {
  const stop = t.stops.find((s) => day >= s.start && day <= s.end);
  return /* HTML */ `<div class="route-summary">
    <span
      >${icon("pin")}<strong
        >${e(stop?.destination.name ?? t.destination.name)}</strong
      ><small
        >${t.stops.length ? "Multi-city trip" : "Your destination"}</small
      ></span
    ><button class="text-button" data-action="route">
      ${icon("map")}Manage route
    </button>
  </div>`;
}

// --- Activities ---
/** Move up, move down, and move-to-day buttons for an activity card. */
export function activityControls(t: Trip, id: string, day: string): string {
  const items = orderedActivities(t, day),
    i = items.findIndex((a) => a.id === id);
  return /* HTML */ `<div class="activity-order">
    <span
      class="drag-handle"
      title="Drag this activity to reorder or drop it on another day"
      >${icon("menu")}</span
    ><button
      data-action="activity-up"
      data-id="${e(id)}"
      aria-label="Move activity up"
      ${i === 0 ? "disabled" : ""}
    >
      ${icon("left")}</button
    ><button
      data-action="activity-down"
      data-id="${e(id)}"
      aria-label="Move activity down"
      ${i === items.length - 1 ? "disabled" : ""}
    >
      ${icon("right")}</button
    ><button
      data-action="move-activity"
      data-id="${e(id)}"
      aria-label="Move activity to another day"
    >
      ${icon("calendar")}
    </button>
  </div>`;
}

// --- Maps ---
/** The Map tab: the map container and the list of pinned activities. */
export function mapView(trip: Trip, day: string): string {
  const items = orderedActivities(trip, day);
  return /* HTML */ `<div class="day-strip" aria-label="Choose a map day">
      ${tripDays(trip.start, trip.end)
        .map(
          (date, i) =>
            /* HTML */ `<button
              class="day ${date === day ? "selected" : ""}"
              data-action="day"
              data-day="${date}"
              aria-pressed="${date === day}"
            >
              <small>DAY ${i + 1}</small
              ><strong>${prettyDate(date, { weekday: "short" })}</strong
              ><span>${prettyDate(date)}</span>
            </button>`,
        )
        .join("")}
    </div>
    <div class="section-heading panel-section">
      <div>
        <h3>Your adventure, on the map.</h3>
        <p>
          Blue pins are activities. Coral pins are cities. Dotted lines connect
          cities, not road routes.
        </p>
      </div>
      <button class="button outline" data-action="route">Manage route</button>
    </div>
    <div class="map-shell">
      <div id="trip-map"></div>
      <p class="map-status" data-map-status role="status">
        Map tiles require internet. Saved pins stay on this device.
      </p>
    </div>
    <div class="map-activity-list">
      ${items.map((a, i) => /* HTML */ `<button data-map-activity="${e(a.id)}"><span>${i + 1}</span><strong>${e(a.title)}</strong><small>${a.place ? "Edit pin" : "Add a location"}</small></button>`).join("") || '<p class="muted">Add an activity to pin a place on your map.</p>'}
    </div>`;
}
