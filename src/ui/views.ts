/**
 * TripQuest: main views.
 *
 * Renders the workspace: sidebar, top bar, trip hero, itinerary, budget, packing, notes, trip
 * grid, and discover. Every user value is escaped before it enters the HTML.
 */

import {
  categoryLabels,
  orderedActivities,
  destinationForDay,
  categories,
  spending,
  tripDays,
  tripStatus,
  weatherLabel,
  type Trip,
  type Workspace,
} from "../core/models";
import { coverFor, destinations } from "../core/destinations";
import type { DataResult, Forecast } from "../services/api";
import { installLabel } from "../features/pwa";
import { expenseView, routeSummary, activityControls, mapView } from "./travel";
import {
  asset,
  escapeHTML as e,
  money,
  prettyDate as date,
  timestamp,
  todayLocal,
} from "./format";
import { icon, categoryIcons } from "./icons";

// --- Types ---
export type View = "planner" | "trips" | "discover" | "archive";

export type Tab = "itinerary" | "budget" | "packing" | "notes" | "map";

/** Everything the views need to render: the workspace plus what is selected and loading. */
export interface ViewState {
  workspace: Workspace;
  active: string;
  day: string;
  tab: Tab;
  view: View;
  weather: DataResult<Forecast> | null;
  weatherLoading: boolean;
  weatherError: string;
  storageError: string;
  mobileMenu: boolean;
  online: boolean;
  filter: string;
  accountLabel?: string;
}

// --- Helpers ---
/** The trip open in the planner. */
export function activeTrip(s: ViewState): Trip | undefined {
  return s.workspace.trips.find((t) => t.id === s.active);
}

/** A button that runs a [data-action] in the controller. */
const action = (
  name: string,
  label: string,
  iconName?: string,
  classes = "button",
) =>
  /* HTML */ `<button class="${classes}" data-action="${name}">
    ${iconName ? icon(iconName) : ""}${label}
  </button>`;

/** <option> elements for every supported currency. */
export function currencyOptions(selected: string): string {
  return ["ILS", "EUR", "USD", "GBP", "JPY", "THB", "CHF", "CAD", "AUD"]
    .map(
      (c) =>
        /* HTML */ `<option ${selected === c ? "selected" : ""}>${c}</option>`,
    )
    .join("");
}

// --- Workspace ---
/** The whole screen for the current state: sidebar, top bar, the current view, and the footer. */
export function renderWorkspace(s: ViewState): string {
  const mobile = matchMedia("(max-width:760px)").matches;
  const t = activeTrip(s),
    name = s.workspace.profile.name || "Traveler",
    initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((n) => n[0])
      .join("")
      .toUpperCase();
  return /* HTML */ ` <aside
      class="sidebar ${s.mobileMenu ? "is-open" : ""}"
      id="sidebar"
      ${mobile && !s.mobileMenu ? "inert" : ""}
      ${mobile && s.mobileMenu ? 'role="dialog" aria-modal="true" aria-label="Navigation"' : ""}
    >
      <a class="brand" href="#" data-action="trips" aria-label="TripQuest home"
        ><span class="brand-full" aria-hidden="true"></span></a
      ><button
        class="mobile-close icon-button"
        data-action="menu"
        aria-label="Close navigation"
      >
        ${icon("x")}
      </button>
      <div class="sidebar-label">YOUR TRAVEL SPACE</div>
      <nav aria-label="Main navigation">
        ${[
          ["trips", "dashboard", "My adventures"],
          ["discover", "compass", "Discover places"],
          ["archive", "archive", "Archived trips"],
        ]
          .map(
            ([view, i, label]) =>
              /* HTML */ `<button
                data-action="${view}"
                class="nav-item ${s.view === view || (s.view === "planner" && view === "trips") ? "active" : ""}"
                ${s.view === view ? 'aria-current="page"' : ""}
              >
                ${icon(i!)}<span>${label}</span>${view === "trips" ? /* HTML */ `<span class="count">${s.workspace.trips.filter((t) => !t.archived).length}</span>` : ""}
              </button>`,
          )
          .join("")}
      </nav>
      <div class="sidebar-label trip-section-label">ON YOUR HORIZON</div>
      <div class="sidebar-trips">
        ${
          s.workspace.trips
            .filter((t) => !t.archived)
            .map((tr) => {
              const c = coverFor(tr);
              return /* HTML */ `<button
                data-action="select-trip"
                data-id="${e(tr.id)}"
                class="sidebar-trip ${s.view === "planner" && s.active === tr.id ? "selected" : ""}"
              >
                <img
                  src="${asset("")}destinations/${c.key}-160.webp"
                  width="40"
                  height="44"
                  alt=""
                  loading="lazy"
                /><span
                  ><strong>${e(tr.destination.name)}</strong
                  ><small>${date(tr.start)} - ${date(tr.end)}</small></span
                >${s.active === tr.id && s.view === "planner" ? '<span class="selected-dot"></span>' : ""}
              </button>`;
            })
            .join("") ||
          '<p class="sidebar-empty">Your next adventure starts here.</p>'
        }
      </div>
      ${action("new-trip", "Plan a new trip", "plus", "new-trip-button")}
      <div class="sidebar-bottom">
        <div class="sidebar-illustration">${icon("globe")}</div>
        <strong>Collect moments,<br />not just destinations.</strong>
        <p>Make a little room for the unexpected.</p>
        <button class="profile-button" data-action="profile">
          <span class="avatar">${e(initials)}</span
          ><span
            ><strong>${e(name)}</strong
            ><small>${e(s.accountLabel ?? "Guest workspace")}</small></span
          >${icon("settings")}
        </button>
      </div>
    </aside>
    ${s.mobileMenu ? '<button class="sidebar-scrim" data-action="menu" aria-label="Close navigation"></button>' : ""}
    <div class="app-content" ${mobile && s.mobileMenu ? "inert" : ""}>
      <header class="topbar">
        <div class="breadcrumbs">
          <button
            class="icon-button mobile-menu"
            data-action="menu"
            aria-label="Open navigation"
            aria-expanded="${s.mobileMenu}"
          >
            ${icon("menu")}</button
          ><span>My workspace</span>${icon("right")}<strong
            >${s.view === "planner" && t ? e(t.destination.name) : s.view === "discover" ? "Discover places" : s.view === "archive" ? "Archive" : "My adventures"}</strong
          >
        </div>
        <div class="header-actions">
          <span
            class="save-status ${s.storageError ? "status-warning" : ""}"
            title="${s.storageError ? "Changes cannot be saved" : "Plans are saved on this device"}"
            >${icon(s.storageError ? "info" : s.online ? "shield" : "offline")}<span
              >${s.storageError ? "Storage needs attention" : s.online ? "Saved on this device" : "Offline mode"}</span
            ></span
          ><button
            class="icon-button"
            data-action="theme"
            aria-label="Switch to ${document.documentElement.dataset.theme === "dark" ? "light" : "dark"} mode"
          >
            ${icon(document.documentElement.dataset.theme === "dark" ? "sun" : "moon")}</button
          ><span class="header-divider"></span
          ><button
            class="icon-button"
            data-action="import"
            aria-label="Import trips"
            title="Import trips"
          >
            ${icon("upload")}</button
          ><button
            class="icon-button"
            data-action="export"
            aria-label="Export backup"
            title="Export backup"
          >
            ${icon("download")}</button
          ><button
            class="avatar avatar-small"
            data-action="profile"
            aria-label="Open local profile"
          >
            ${e(initials)}
          </button>
        </div>
      </header>
      <main id="main" tabindex="-1">
        ${s.storageError ? /* HTML */ `<div class="notice warning">${icon("info")}<span>${e(s.storageError)}</span><button class="text-button" data-action="recover">Recovery options</button></div>` : ""}${s.view === "planner" && t ? planner(s, t) : s.view === "discover" ? discover() : tripGrid(s)}
        <footer>
          <div class="footer-brand">
            <img
              src="${asset("")}brand/mark.svg"
              width="18"
              height="18"
              alt=""
            />
            <div>
              <p>Travel planner · Portfolio demonstration</p>
              <p>
                &copy; ${new Date().getFullYear()} TripQuest. Built by
                <a
                  class="footer-credit"
                  href="https://nm-dev.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  >${icon("code")}&nbsp;NM Dev.</a
                >
              </p>
            </div>
          </div>
          <div class="footer-actions">
            <button data-action="about" class="text-button">
              About & data sources</button
            ><button data-action="install" class="text-button">
              ${icon("download")} ${installLabel()}
            </button>
          </div>
        </footer>
      </main>
    </div>`;
}

// --- Planner ---
/** The planner for one trip: hero, stats, tabs, and the side panels. */
function planner(s: ViewState, t: Trip): string {
  const days = tripDays(t.start, t.end),
    cover = coverFor(t),
    total = spending(t.activities),
    completed = t.activities.filter((a) => a.completed).length;
  return /* HTML */ `<div class="page-heading">
      <div>
        <div class="eyebrow">A LITTLE PLANNING. A LOT OF POSSIBILITY.</div>
        <h1>Your next chapter<span>.</span></h1>
        <p>Good plans leave room for great stories.</p>
      </div>
      ${action("new-trip", "New adventure", "plus", "button primary")}
    </div>
    <section class="trip-hero">
      <img
        class="hero-photo"
        ${t.coverPhoto ? `data-photo="${e(t.coverPhoto)}"` : ""}
        src="${asset("")}destinations/${cover.key}.webp"
        width="1400"
        height="850"
        alt="${e(cover.credit)}"
        fetchpriority="high"
      />
      <div class="hero-gradient"></div>
      <div class="hero-copy">
        <span class="hero-label"
          >${icon(t.sample ? "sparkles" : "pin")}${t.sample ? "A LITTLE INSPIRATION · SAMPLE TRIP" : t.archived ? "FROM YOUR TRAVEL ARCHIVE" : "YOUR NEXT ADVENTURE"}</span
        >
        <h2>
          ${e(t.destination.name)}<span>, ${e(t.destination.country)}</span>
        </h2>
        <p>${e(t.name)}</p>
        <div class="hero-meta">
          <span
            >${icon("calendar")}${date(t.start)} -
            ${date(t.end, { month: "short", day: "numeric", year: "numeric" })}</span
          ><span
            >${icon("users")}${t.travelers}
            ${t.travelers === 1 ? "traveler" : "travelers"}</span
          ><span class="hero-status"
            >${icon("plane")}${tripStatus(t, todayLocal())}</span
          >
        </div>
      </div>
      <div class="hero-actions">
        ${action("custom-cover", "Cover", "image", "button hero-button")}${action("edit-trip", "Edit trip", "pencil", "button hero-button")}<button
          class="icon-button hero-more"
          data-action="trip-options"
          aria-label="Trip options"
        >
          ${icon("more")}
        </button>
      </div>
      <div class="hero-photo-note">
        ${icon("image")}
        ${t.coverPhoto ? "Personal cover" : e(cover.credit) + " · Unsplash"}
      </div>
    </section>
    <section class="stats" aria-label="Trip summary">
      <div>
        ${icon("calendar", "stat-icon")}<span
          ><small>Days to discover</small
          ><strong>${days.length}<span>days of possibility</span></strong></span
        >
      </div>
      <div>
        ${icon("compass", "stat-icon")}<span
          ><small>Plans in the making</small
          ><strong
            >${t.activities.length}<span
              >${completed ? "with " + completed + " completed" : "activities planned"}</span
            ></strong
          ></span
        >
      </div>
      <div>
        ${icon("wallet", "stat-icon")}<span
          ><small>Your travel budget</small
          ><strong
            >${money(t.budget, t.currency)}<span
              >${t.currency} · ${money(t.budget / t.travelers, t.currency)} per
              person</span
            ></strong
          ></span
        >
      </div>
    </section>
    <div class="planner-grid">
      <section class="planner-main">
        <div class="tabs" role="tablist" aria-label="Trip sections">
          ${[
            ["itinerary", "calendar", "Itinerary"],
            ["map", "map", "Map"],
            ["budget", "wallet", "Budget"],
            ["packing", "packing", "Packing"],
            ["notes", "pencil", "Notes"],
          ]
            .map(
              ([key, i, label]) =>
                /* HTML */ `<button
                  role="tab"
                  id="tab-${key}"
                  aria-controls="trip-panel"
                  aria-selected="${s.tab === key}"
                  tabindex="${s.tab === key ? 0 : -1}"
                  data-action="tab"
                  data-tab="${key}"
                  class="${s.tab === key ? "selected" : ""}"
                >
                  ${icon(i!)}${label}${key === "packing" && t.packing.length ? /* HTML */ `<span class="tab-count">${t.packing.filter((p) => p.packed).length}/${t.packing.length}</span>` : ""}
                </button>`,
            )
            .join("")}
        </div>
        <div id="trip-panel" role="tabpanel" aria-labelledby="tab-${s.tab}">
          ${s.tab === "itinerary" ? itinerary(s, t) : s.tab === "map" ? mapView(t, s.day) : s.tab === "budget" ? budget(t) : s.tab === "packing" ? packing(t) : notes(t)}
        </div>
      </section>
      <aside class="right-rail">
        <section class="panel weather-panel">
          <div class="panel-heading">
            <h3>Pack for the forecast</h3>
            ${icon("sun")}
          </div>
          <div id="weather-content" aria-live="polite">
            ${weatherView(s, t)}
          </div>
          <button
            class="text-button weather-refresh"
            data-action="refresh-weather"
          >
            Refresh forecast
          </button>
        </section>
        ${budgetCard(t, total)}${converter(t, s.workspace.profile.homeCurrency)}
        <div class="local-note">
          ${icon("shield")}<span
            >Your plans stay with you.<small
              >Saved locally. Export to keep a backup.</small
            ></span
          >
        </div>
      </aside>
    </div>
    ${printItinerary(t)}`;
}

/** The Itinerary tab: day picker and the day's activities. */
function itinerary(s: ViewState, t: Trip): string {
  const days = tripDays(t.start, t.end),
    activities = orderedActivities(t, s.day);
  return /* HTML */ `<div class="day-strip" aria-label="Choose a day">
      ${days.map((d, i) => /* HTML */ `<button class="day ${d === s.day ? "selected" : ""}" data-action="day" data-day="${d}" aria-pressed="${d === s.day}"><small>DAY ${i + 1}</small><strong>${date(d, { weekday: "short" })}</strong><span>${date(d)}</span>${t.activities.some((a) => a.date === d) ? '<i aria-hidden="true"></i>' : ""}</button>`).join("")}
    </div>
    <div class="section-heading">
      <div>
        <h3>${date(s.day, { weekday: "long" })}<span>${date(s.day)}</span></h3>
        <p>Leave a little space for the unexpected.</p>
      </div>
      ${action("add-activity", "Add activity", "plus", "button outline")}
    </div>
    ${routeSummary(t, s.day)}
    <p class="order-hint">
      Drag to reorder or drop onto another day. Arrow controls also work with a
      keyboard. Times stay as entered.
    </p>
    <div class="timeline">
      ${
        activities.length
          ? activities
              .map(
                (a) =>
                  /* HTML */ `<article
                    class="activity ${a.completed ? "completed" : ""}"
                    draggable="true"
                    data-activity-id="${e(a.id)}"
                  >
                    <div class="activity-time">${e(a.time)}<span></span></div>
                    <div class="activity-card">
                      <span class="activity-icon category-${a.category}"
                        >${icon(categoryIcons[a.category]!)}</span
                      >
                      <div class="activity-copy">
                        <small class="category-label"
                          >${categoryLabels[a.category]}</small
                        >
                        <h4>${e(a.title)}</h4>
                        ${a.notes ? /* HTML */ `<p>${e(a.notes)}</p>` : ""}${activityControls(t, a.id, s.day)}
                        <div class="activity-links">
                          <a
                            href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.place ? `${a.place.latitude},${a.place.longitude}` : a.title + " " + destinationForDay(t, a.date).name)}"
                            target="_blank"
                            rel="noreferrer"
                            >${icon("pin")} Find on map</a
                          ><button
                            data-action="edit-activity"
                            data-id="${e(a.id)}"
                            class="text-button"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                      <div class="activity-end">
                        <strong
                          >${a.cost ? money(a.cost, t.currency) : "Free"}</strong
                        ><button
                          class="check-button ${a.completed ? "checked" : ""}"
                          data-action="complete-activity"
                          data-id="${e(a.id)}"
                          aria-label="${a.completed ? "Mark incomplete: " : "Mark complete: "}${e(a.title)}"
                          aria-pressed="${a.completed}"
                        >
                          ${icon(a.completed ? "check" : "done")}
                        </button>
                      </div>
                    </div>
                  </article>`,
              )
              .join("")
          : emptyState(
              "A day full of possibility",
              "Add your first stop, or leave room to wander.",
              "add-activity",
              "Add an activity",
              "compass",
            )
      }
    </div>
    <div class="itinerary-end">
      ${icon("sparkles")}The best moments aren’t always on the itinerary.
    </div>`;
}

// --- Budget ---
/** The budget summary card in the side panel. */
function budgetCard(t: Trip, total: number): string {
  const remaining = t.budget - total,
    pct = t.budget ? Math.min(100, (total / t.budget) * 100) : total ? 100 : 0;
  return /* HTML */ `<section class="panel">
    <div class="panel-heading">
      <h3>A little budget check</h3>
      ${icon("wallet")}
    </div>
    <p class="muted">Plan the memories. Mind the spending.</p>
    <div class="budget-number">
      ${money(total, t.currency)}<small
        >of ${money(t.budget, t.currency)}</small
      >
    </div>
    <div
      class="progress ${remaining < 0 ? "over" : ""}"
      role="meter"
      aria-label="Budget allocated"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow="${pct}"
      aria-valuetext="${money(total, t.currency)} planned of ${money(t.budget, t.currency)}"
    >
      <span style="width:${pct}%"></span>
    </div>
    <div class="budget-caption">
      <span>Planned expenses</span
      ><strong class="${remaining < 0 ? "over-text" : ""}"
        >${remaining < 0 ? "Over by " + money(-remaining, t.currency) : money(remaining, t.currency) + " left"}</strong
      >
    </div>
  </section>`;
}

/** The Budget tab: planned costs by category, per person and per day, and the expense list. */
function budget(t: Trip): string {
  const total = spending(t.activities);
  return /* HTML */ `<div class="section-heading panel-section">
      <div>
        <h3>Make every experience count.</h3>
        <p>
          Estimates in ${t.currency} for ${t.travelers}
          ${t.travelers === 1 ? "traveler" : "travelers"}.
        </p>
      </div>
      ${action("edit-trip", "Edit budget", "pencil", "button outline")}
    </div>
    <div class="budget-summary">
      <div>
        <span>Total budget</span><strong>${money(t.budget, t.currency)}</strong>
      </div>
      <div>
        <span>Per person / day</span
        ><strong
          >${money(t.budget / t.travelers / tripDays(t.start, t.end).length, t.currency)}</strong
        >
      </div>
    </div>
    <div class="expense-list">
      ${categories
        .map((c) => {
          const amount = spending(t.activities.filter((a) => a.category === c));
          return /* HTML */ `<div class="expense-row">
            <span class="activity-icon category-${c}"
              >${icon(categoryIcons[c]!)}</span
            >
            <div>
              <strong>${categoryLabels[c]}</strong>
              <div class="mini-bar">
                <span
                  style="width:${total ? (amount / total) * 100 : 0}%"
                ></span>
              </div>
            </div>
            <strong>${money(amount, t.currency)}</strong>
          </div>`;
        })
        .join("")}
      <div class="expense-total">
        <span>Total planned</span><strong>${money(total, t.currency)}</strong>
      </div>
    </div>
    <div class="notice">
      ${icon("info")}<span
        >Activity costs are estimates. Paid expenses below track actual spending
        separately. Currency is locked once amounts are recorded.</span
      >
    </div>
    ${expenseView(t)}`;
}

// --- Packing and notes ---
/** The Packing tab: progress and the checklist. */
function packing(t: Trip): string {
  const done = t.packing.filter((p) => p.packed).length;
  return /* HTML */ `<div class="section-heading panel-section">
      <div>
        <h3>A little preparation goes a long way.</h3>
        <p>${done} of ${t.packing.length} essentials packed.</p>
      </div>
      ${action("packing-defaults", "Add essentials", "plus", "button outline")}
    </div>
    <form id="packing-form" class="inline-form">
      <label class="sr-only" for="packing-title">New packing item</label
      ><input
        id="packing-title"
        name="title"
        placeholder="Something you don’t want to forget…"
        maxlength="100"
        required
      /><button class="button primary" type="submit">${icon("plus")}Add</button>
    </form>
    <div class="packing-list">
      ${
        t.packing.length
          ? t.packing
              .map(
                (p) =>
                  /* HTML */ `<div class="packing-item">
                    <label
                      ><input
                        type="checkbox"
                        name="packed"
                        value="${e(p.id)}"
                        data-packing="${e(p.id)}"
                        ${p.packed ? "checked" : ""}
                      /><span>${e(p.title)}</span></label
                    ><button
                      class="icon-button"
                      data-action="remove-packing"
                      data-id="${e(p.id)}"
                      aria-label="Remove ${e(p.title)}"
                    >
                      ${icon("x")}
                    </button>
                  </div>`,
              )
              .join("")
          : emptyState(
              "Travel light. Remember the essentials.",
              "Add your own items or start with our essentials.",
              "packing-defaults",
              "Add essentials",
              "luggage",
            )
      }
    </div>`;
}

/** The Notes tab: a free-form text area saved on demand. */
function notes(t: Trip): string {
  return /* HTML */ `<div class="section-heading panel-section">
      <div>
        <h3>The little details worth remembering.</h3>
        <p>Addresses, ideas, and things you don’t want to forget.</p>
      </div>
    </div>
    <form id="notes-form">
      <label for="trip-notes">Trip notes</label
      ><textarea
        id="trip-notes"
        name="notes"
        rows="12"
        maxlength="3000"
        placeholder="A restaurant someone recommended. A phrase to learn. A reminder to take the scenic route…"
      >
${e(t.notes)}</textarea>
      <div class="form-footer">
        <small
          >Stored only in this browser. Avoid storing passwords or sensitive
          documents.</small
        ><button class="button primary" type="submit">Save notes</button>
      </div>
    </form>`;
}

// --- Side panels ---
/** The currency converter in the side panel. */
function converter(t: Trip, home: string): string {
  return /* HTML */ `<section class="panel converter">
    <div class="panel-heading">
      <h3>Across currencies</h3>
      ${icon("globe")}
    </div>
    <form id="convert-form">
      <div class="currency-input">
        <input
          type="number"
          min="0"
          max="100000000"
          step="0.01"
          value="100"
          aria-label="Amount to convert"
          name="amount"
          required
        /><select name="from" aria-label="From currency">
          ${currencyOptions(t.currency)}
        </select>
      </div>
      <div class="currency-target">
        <span>Convert to</span
        ><select name="to" aria-label="To currency">
          ${currencyOptions(home === t.currency ? (home === "EUR" ? "USD" : "EUR") : home)}
        </select>
      </div>
      <button class="button outline full" type="submit">Convert amount</button>
    </form>
    <p id="convert-result" role="status" class="conversion-result">
      Reference rates. Your bank’s rate may differ.
    </p>
  </section>`;
}

/**
 * The forecast panel: loading, error, the days of the trip that have a forecast, and when it was
 * fetched.
 */
export function weatherView(s: ViewState, t: Trip): string {
  const destination = destinationForDay(t, s.day);
  const stop = t.stops.find((stop) => s.day >= stop.start && s.day <= stop.end);
  const period = stop ?? t;
  if (s.weatherLoading)
    return /* HTML */ `<div class="weather-skeleton" role="status">
      ${icon("cloud")}<span>Checking the skies…</span>
    </div>`;
  if (s.weatherError)
    return /* HTML */ `<div class="weather-error">
      ${icon("cloud")}
      <p>${e(s.weatherError)}</p>
    </div>`;
  if (!s.weather)
    return '<p class="muted">Check the forecast before you go.</p>';
  const { data: w, cached, fetchedAt } = s.weather;
  const indices = w.time
    .map((d, i) => ({ d, i }))
    .filter(
      (x) =>
        x.d >= period.start &&
        x.d <= period.end &&
        destinationForDay(t, x.d) === destination,
    );
  if (!indices.length)
    return /* HTML */ `<div class="weather-unavailable">
        ${icon("cloud")}<strong>A little further on the horizon.</strong>
        <p>Forecasts cover the next 16 days. Check back closer to your trip.</p>
      </div>
      ${cached ? /* HTML */ `<p class="data-stamp">Saved data · ${timestamp(fetchedAt)}</p>` : ""}`;
  const first = indices[0]!.i;
  const weatherIcon = (code: number) =>
    code < 4
      ? "sun"
      : code < 50
        ? "cloud"
        : code < 70
          ? "rain"
          : code < 80
            ? "snow"
            : code < 90
              ? "rain"
              : "cloud";
  return /* HTML */ `<div class="weather-current">
      ${icon(weatherIcon(w.weather_code[first]!))}<strong
        >${Math.round(w.temperature_2m_max[first]!)}°<small
          >${weatherLabel(w.weather_code[first]!)}</small
        ></strong
      ><span>Daily high<br />${e(destination.name)}</span>
    </div>
    <div class="forecast-days">
      ${indices
        .slice(0, 4)
        .map(
          ({ d, i }) =>
            /* HTML */ `<div>
              <small>${date(d, { weekday: "short" })}</small
              >${icon(weatherIcon(w.weather_code[i]!))}<strong
                >${Math.round(w.temperature_2m_max[i]!)}°
                <span>${Math.round(w.temperature_2m_min[i]!)}°</span></strong
              ><small
                >${w.precipitation_probability_max[i] === null ? "-" : w.precipitation_probability_max[i] + "%"}
                rain</small
              >
            </div>`,
        )
        .join("")}
    </div>
    <p class="data-stamp">
      ${cached ? "Saved forecast" : "Updated"} ·
      ${timestamp(fetchedAt)}${indices.length < tripDays(t.start, t.end).length ? " · Partial trip coverage" : ""}
    </p>`;
}

// --- Other views ---
/** The Discover view: the curated destinations. */
function discover(): string {
  return /* HTML */ `<div class="page-heading">
      <div>
        <div class="eyebrow">FOLLOW YOUR CURIOSITY</div>
        <h1>Somewhere new<span>.</span></h1>
        <p>A few places to get your imagination going.</p>
      </div>
      ${action("new-trip", "Choose another city", "search", "button outline")}
    </div>
    <div class="discover-intro">
      ${icon("compass")}
      <p>
        No bookings. No algorithms choosing for you. Just a starting point for
        your next story.
      </p>
    </div>
    <div class="destination-grid">
      ${destinations
        .map(
          (d) =>
            /* HTML */ `<article class="destination-card">
              <img
                src="${asset("")}destinations/${d.key}-640.webp"
                srcset="
                  ${asset("")}destinations/${d.key}-640.webp  640w,
                  ${asset("")}destinations/${d.key}.webp     1400w
                "
                sizes="(max-width:500px) 100vw, (max-width:1200px) 50vw, 33vw"
                alt="${e(d.credit)}"
                width="700"
                height="500"
                loading="lazy"
              />
              <div class="destination-info">
                <small>${e(d.country)}</small>
                <h2>${e(d.label)}</h2>
                <p>${e(d.tag)}</p>
                <button
                  class="button outline full"
                  data-action="preset"
                  data-key="${d.key}"
                >
                  ${icon("plus")}Plan a trip here
                </button>
              </div>
            </article>`,
        )
        .join("")}
    </div>
    <p class="image-note">
      Photos are destination or regional inspiration. Exact image sources and
      credits are listed in About.
    </p>`;
}

/** The My trips and Archive views: a searchable grid of trip cards. */
function tripGrid(s: ViewState): string {
  const archived = s.view === "archive",
    trips = s.workspace.trips.filter(
      (t) =>
        t.archived === archived &&
        `${t.name} ${t.destination.name} ${t.destination.country}`
          .toLowerCase()
          .includes(s.filter.toLowerCase()),
    );
  return /* HTML */ `<div class="page-heading">
      <div>
        <div class="eyebrow">
          ${archived ? "STORIES WORTH KEEPING" : "YOUR WORLD, WAITING"}
        </div>
        <h1>
          ${archived ? "The memory collection" : "Every adventure starts here"}<span
            >.</span
          >
        </h1>
        <p>
          ${archived ? "Keep your favorite chapters close." : "A weekend away or a world of possibility. Make it yours."}
        </p>
      </div>
      ${action("new-trip", "New adventure", "plus", "button primary")}
    </div>
    <div class="trip-toolbar">
      <label class="search-field"
        >${icon("search")}<input
          id="trip-filter"
          type="search"
          placeholder="Search your trips"
          value="${e(s.filter)}"
          aria-label="Search your trips" /></label
      ><span
        >${trips.length}
        ${trips.length === 1 ? "adventure" : "adventures"}</span
      >
    </div>
    <div class="trip-grid">
      ${
        trips
          .map((t) => {
            const c = coverFor(t);
            return /* HTML */ `<article class="saved-trip-card">
              <button
                class="trip-cover-button"
                data-action="select-trip"
                data-id="${e(t.id)}"
                aria-label="Open ${e(t.name)}"
              >
                <img
                  ${t.coverPhoto ? `data-photo="${e(t.coverPhoto)}"` : ""}
                  src="${asset("")}destinations/${c.key}-640.webp"
                  srcset="
                    ${asset("")}destinations/${c.key}-640.webp  640w,
                    ${asset("")}destinations/${c.key}.webp     1400w
                  "
                  sizes="(max-width:500px) 100vw, (max-width:1200px) 50vw, 33vw"
                  alt="${e(c.credit)}"
                  width="700"
                  height="450"
                  loading="lazy"
                /><span class="trip-duration"
                  >${tripDays(t.start, t.end).length} days</span
                >
              </button>
              <div class="saved-trip-info">
                <small>${e(t.destination.country)}</small>
                <h2>
                  <button data-action="select-trip" data-id="${e(t.id)}">
                    ${e(t.destination.name)}
                  </button>
                </h2>
                <p>${e(t.name)}</p>
                <div class="trip-card-meta">
                  <span
                    >${icon("calendar")}${date(t.start)} - ${date(t.end)}</span
                  ><span>${icon("users")}${t.travelers}</span>
                </div>
                <div class="trip-card-bottom">
                  <span>${t.activities.length} activities</span
                  ><strong>${money(t.budget, t.currency)}</strong>
                </div>
              </div>
            </article>`;
          })
          .join("") ||
        emptyState(
          archived
            ? "No chapters archived yet."
            : "Your next story is waiting.",
          archived
            ? "Archive a trip from its options to keep it here."
            : "Plan your first trip or discover somewhere new.",
          archived ? "trips" : "new-trip",
          archived ? "My adventures" : "Plan an adventure",
          "globe",
        )
      }
    </div>`;
}

/** An empty-state card with an icon, text, and one action. */
export function emptyState(
  title: string,
  copy: string,
  actionName: string,
  label: string,
  iconName = "compass",
): string {
  return /* HTML */ `<div class="empty-state">
    ${icon(iconName)}
    <h3>${title}</h3>
    <p>${copy}</p>
    ${action(actionName, label, "plus", "button outline")}
  </div>`;
}

// --- Print ---
/** Every day of the trip, shown only when printing. */
function printItinerary(t: Trip): string {
  return /* HTML */ `<section class="print-itinerary">
    <h2>${e(t.name)} · Full itinerary</h2>
    ${tripDays(t.start, t.end)
      .map(
        (day) =>
          /* HTML */ `<section class="print-day">
            <h3>
              ${date(day, { weekday: "long", month: "short", day: "numeric" })}
            </h3>
            ${
              orderedActivities(t, day)
                .map(
                  (a) =>
                    /* HTML */ `<article>
                      <strong>${e(a.time)} · ${e(a.title)}</strong
                      ><span>${money(a.cost, t.currency)}</span>
                      <p>${e(a.notes)}</p>
                    </article>`,
                )
                .join("") || "<p>No activities planned.</p>"
            }
          </section>`,
      )
      .join("")}${
      t.notes
        ? /* HTML */ `<h3>Trip notes</h3>
            <p>${e(t.notes)}</p>`
        : ""
    }
  </section>`;
}
