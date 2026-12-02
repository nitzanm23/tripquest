/**
 * TripQuest: maps.
 *
 * Leaflet maps of the trip's cities and activities, and the pin picker in the activity form. Map
 * tiles load only while a map is open and are never cached offline.
 */

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  destinationForDay,
  orderedActivities,
  type Destination,
  type Trip,
} from "../core/models";

// --- Base map ---
/** Tile server, overridable at build time with VITE_MAP_TILES (see .env.example). */
const tileURL =
  import.meta.env.VITE_MAP_TILES ||
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

/**
 * Creates a Leaflet map centered on a destination, with tiles, attribution, and a tile error
 * message.
 */
function base(container: HTMLElement, d: Destination): L.Map {
  const map = L.map(container, { scrollWheelZoom: false }).setView(
    [d.latitude, d.longitude],
    12,
  );
  container.setAttribute(
    "aria-label",
    "Interactive travel map. Use arrow keys to pan and plus or minus to zoom.",
  );
  L.tileLayer(tileURL, {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  })
    .on("tileerror", () => {
      const status =
        container.parentElement?.querySelector("[data-map-status]");
      if (status)
        status.textContent =
          "Base map tiles are unavailable. Saved coordinates and pins are still shown.";
    })
    .addTo(map);
  return map;
}

/** A numbered, colored pin with a label. */
function marker(
  map: L.Map,
  lat: number,
  lng: number,
  label: string,
  index: number,
  color = "blue",
): L.Marker {
  const pin = L.marker([lat, lng], {
    icon: L.divIcon({
      className: "trip-map-pin",
      html: /* HTML */ `<span class="${color}">${index}</span>`,
      iconSize: [30, 38],
      iconAnchor: [15, 38],
    }),
    title: label,
    alt: label,
  });

  const popup = document.createElement("div");
  popup.textContent = label;
  pin.bindPopup(popup).addTo(map);
  return pin;
}

// --- Trip map ---
/** The Map tab: the trip's cities and the day's pinned activities. Returns a cleanup function. */
export function mountTripMap(
  container: HTMLElement,
  trip: Trip,
  day: string,
  onEdit: (id: string) => void,
): () => void {
  const map = base(container, destinationForDay(trip, day));
  const scope = container.closest("#trip-panel") ?? container.parentElement;
  const bounds: L.LatLngTuple[] = [];
  const cities = [
    { destination: trip.destination },
    ...[...trip.stops].sort((a, b) => a.start.localeCompare(b.start)),
  ];
  cities.forEach((stop, i) => {
    const d = stop.destination;
    bounds.push([d.latitude, d.longitude]);
    marker(map, d.latitude, d.longitude, d.name, i + 1, "coral");
  });

  if (bounds.length > 1)
    L.polyline(bounds, { color: "#f97360", weight: 2, dashArray: "5 7" }).addTo(
      map,
    );
  orderedActivities(trip, day).forEach((a, i) => {
    if (!a.place) return;
    const point: L.LatLngTuple = [a.place.latitude, a.place.longitude];
    bounds.push(point);
    marker(map, a.place.latitude, a.place.longitude, a.title, i + 1).on(
      "click",
      () => {
        const button = scope?.querySelector<HTMLElement>(
          `[data-map-activity="${CSS.escape(a.id)}"]`,
        );
        button?.focus();
      },
    );
  });

  if (bounds.length > 1)
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
  scope
    ?.querySelectorAll<HTMLButtonElement>("[data-map-activity]")
    .forEach((b) =>
      b.addEventListener("click", () => onEdit(b.dataset.mapActivity!)),
    );
  requestAnimationFrame(() => {
    if (container.isConnected) map.invalidateSize();
  });

  return () => map.remove();
}

// --- Location picker ---
/**
 * The pin picker in the activity form. Calls `onPick` with the clicked point and returns a cleanup
 * function.
 */
export function mountPicker(
  container: HTMLElement,
  d: Destination,
  onPick: (lat: number, lng: number) => void,
  point?: { latitude: number; longitude: number },
): () => void {
  const map = base(container, d);
  let pin: L.Marker | undefined;
  if (point) {
    pin = marker(
      map,
      point.latitude,
      point.longitude,
      "Selected activity location",
      1,
    );
    map.setView([point.latitude, point.longitude], 14);
  }

  map.on("click", (event) => {
    pin?.remove();
    pin = marker(
      map,
      event.latlng.lat,
      event.latlng.lng,
      "Selected activity location",
      1,
    );
    onPick(
      Number(event.latlng.lat.toFixed(6)),
      Number(event.latlng.lng.toFixed(6)),
    );
  });

  requestAnimationFrame(() => {
    if (container.isConnected) map.invalidateSize();
  });

  return () => map.remove();
}
