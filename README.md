<a id="top"></a>

<div align="center">

  <img src="./public/brand/logo.svg" alt="TripQuest logo" width="420" />

  <h1>🧭 TripQuest</h1>

  <h3>A local-first travel planner for itineraries, budgets, packing lists, and forecasts, built with Vite and TypeScript.</h3>

  <p>
    <a href="https://nitzanm23.github.io/tripquest/">
      <img src="https://img.shields.io/badge/🌐_Live_Demo-Visit-4CAF50?style=for-the-badge" alt="Open the live demo" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/PWA-5A0FC8?logo=pwa&logoColor=white" alt="Progressive Web App" />
    <img src="https://img.shields.io/badge/Leaflet-199900?logo=leaflet&logoColor=white" alt="Leaflet" />
    <img src="https://img.shields.io/badge/Zod-3E67B1?logo=zod&logoColor=white" alt="Zod" />
    <img src="https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white" alt="Tested with Vitest" />
    <a href="https://github.com/nitzanm23/tripquest/actions/workflows/ci.yml">
      <img src="https://github.com/nitzanm23/tripquest/actions/workflows/ci.yml/badge.svg" alt="CI status" />
    </a>
  </p>

</div>

<p align="center">
  <img src="./docs/demo.gif" alt="TripQuest demo on desktop: entering as a guest, the Lisbon sample trip with its forecast, the budget and packing tabs, the dark theme, and the Discover page" width="100%" />
</p>

---

## 🎯 Overview

**TripQuest** is a travel planner that runs entirely in the browser. You create a trip, plan each day hour by hour, set a budget and record what you actually paid, pack with a checklist, and check the forecast for your destination, all in one workspace.

It is built with a full toolchain: Vite, strict TypeScript, Zod schemas for every piece of saved data, ESLint, Prettier, and 75 automated tests. It installs as an app (PWA) and keeps working offline after the first visit.

> **Scope:** A frontend demo with no server. Accounts, trips, and photos are saved in your own browser (`localStorage` and IndexedDB) and are not synced between devices. The forecast (Open-Meteo), exchange rates (Frankfurter), and map tiles (OpenStreetMap) are real public services. The Lisbon trip you start with is sample content.

---

## 🧭 How It Works

1. Choose **Explore as a guest**, or create a local account to keep your trips separate on this browser.
2. Press **New adventure**, search for a city, and set the dates and number of travelers.
3. Add activities to each day: a time, a category, a cost estimate, notes, and an optional map pin.
4. Open the **Budget**, **Packing**, **Map**, and **Notes** tabs. The forecast and the currency converter sit beside the plan.
5. Export the itinerary to your calendar (`.ics`), print it, or download a backup of the whole workspace.

---

## ✨ Features

- **Trips:** Create, edit, duplicate, archive, and restore trips of 1 to 60 days for up to 50 travelers, with one of eight destination covers or your own photo. The trip header counts down to departure ("Starts in 3 days"), then shows the day of the trip ("Day 2 of 4").
- **Daily itinerary:** Timed activities with categories, notes, costs, and a done state. Reorder them by drag and drop, or with buttons that also work from the keyboard, and move them between days.
- **Multi-city routes:** Add more cities with their own dates. Each day then shows the right city's forecast and timezone.
- **Budget and expenses:** A planned budget per category with per-person and per-day figures, plus a separate list of what was actually paid.
- **Live data:** City search and a 16-day forecast from Open-Meteo, and reference exchange rates from Frankfurter. Saved responses keep working offline and show when they were fetched.
- **Maps:** Leaflet maps of the trip's cities and activities, and a pin picker in the activity form.
- **Packing, notes, calendar, and print:** A packing checklist, free-form notes, an `.ics` export, and a clean print layout.
- **Install and offline:** A PWA with maskable icons and a precached app shell. Updates are applied only when you agree.
- **Light, dark, and system themes**, a responsive layout from 390 px up, and keyboard-accessible controls.

---

## 🧠 Technical Highlights

- **Every saved byte is validated:** Trips, accounts, backups, and API responses all pass Zod schemas before the app uses them. If the saved workspace is invalid, the app blocks automatic saves and offers recovery instead of overwriting it.
- **Save first, then render:** Every action changes a copy of the workspace and saves it. The screen updates only after the save succeeds. A full storage quota shows a message and leaves the previous data untouched.
- **Local accounts with a slow hash:** Passwords are hashed with PBKDF2-SHA-256 (600,000 iterations, a random salt per account) through the Web Crypto API, and only the hash is saved. Sessions last 12 hours, or 7 days with "Remember me". It is a demonstration, not a security boundary: a real product would verify passwords on a server.
- **Resilient network code:** Requests have a 12-second timeout, a new search cancels the previous one, responses are validated, and a failed request falls back to the last saved copy with its date.
- **Correct dates and times:** Calendar export uses each day's destination timezone and rejects a time that falls in a daylight-saving gap instead of shifting it silently.
- **Photos without bloat:** Uploaded covers are decoded, resized to 1600 px, re-encoded as WebP, and stored in IndexedDB per owner. Backups include them.
- **Safe rendering:** Views are template strings, and every user value is escaped before it enters the HTML. Only the Lucide icons in use end up in the bundle.
- **One origin, many projects:** Storage keys follow the `tripquest:<name>:v1` convention because my projects share one GitHub Pages origin.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    main["main.ts"] --> controller["app/controller.ts<br/>state and user actions"]
    controller --> ui["ui/*<br/>views, dialogs, formatting"]
    controller --> features["features/*<br/>maps, accounts UI, PWA, theme"]
    controller --> services["services/*<br/>storage, accounts, photos, APIs, calendar"]
    services --> core["core/*<br/>Zod models, destinations, storage keys"]
    ui --> core
```

| Layer       | Responsibility                                                                               | Touches the DOM |
| ----------- | -------------------------------------------------------------------------------------------- | :-------------: |
| `core/`     | Zod schemas and pure rules for trips, dates, and budgets, plus destinations and storage keys |       No        |
| `services/` | Browser storage, local accounts, IndexedDB photos, live data, calendar export                |       No        |
| `ui/`       | HTML for every view and dialog, escaping, formatting, and icons                              |       Yes       |
| `features/` | Maps, the account dialog, destination search, travel tools, theme, and PWA                   |       Yes       |
| `app/`      | Workspace state and every user action, saved before the screen updates                       |       Yes       |

---

## 🧪 Testing

The project has **75 tests** written with [Vitest](https://vitest.dev/), which runs the TypeScript sources directly through Vite. Most suites run in Node. The app tests load the real page into a simulated browser ([happy-dom](https://github.com/capricorn86/happy-dom), chosen over jsdom because it implements the native `<dialog>` methods `showModal()` and `close()` that the app uses) and use it like a visitor:

```bash
npm test
```

| File                     | What it checks                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/app.test.ts`      | The page in a simulated browser: the entry dialog, the guest workspace, tabs, completing an activity, packing, navigation, an offline forecast, and saving |
| `tests/product.test.ts`  | Multi-city routes, currency locks, activity order, imports, invalid saved data, resets                                                                     |
| `tests/domain.test.ts`   | Dates, the trip countdown, budgets, schema limits, duplicate ids                                                                                           |
| `tests/api.test.ts`      | Response validation, timeouts and cancellation, network errors, caching, offline data                                                                      |
| `tests/storage.test.ts`  | Saving, loading, backups, a full quota, the storage key convention                                                                                         |
| `tests/accounts.test.ts` | Registration, password hashing, sign-in, sessions, sign-out, per-owner workspaces                                                                          |
| `tests/travel.test.ts`   | Expenses, route stops, activity moves, duplicated trips                                                                                                    |
| `tests/photos.test.ts`   | Cover storage in IndexedDB, per-owner cleanup, photo backups                                                                                               |
| `tests/calendar.test.ts` | Timezones, daylight-saving gaps, `.ics` escaping and line folding                                                                                          |
| `tests/copy.test.ts`     | App text and this README use plain hyphens, never en or em dashes                                                                                          |

`npm run check` runs the type check, ESLint, Prettier, and the tests together. The built app was also checked in Chrome at 390 px and 1440 px in both themes, with Lighthouse (100 in all four categories on the opening screen) and `html-validate`.

---

## 🧰 Tech Stack

- **TypeScript 6.0 (strict)** and **Vite 8:** no UI framework, so views are escaped template strings
- **Zod 4:** schemas for saved data, backups, and API responses
- **Leaflet 1.9** with OpenStreetMap tiles
- **vite-plugin-pwa (Workbox):** manifest, precached app shell, update prompt
- **Web APIs:** Web Crypto (PBKDF2), `localStorage`, IndexedDB, Canvas for image resizing, native `<dialog>`
- **Lucide:** icons, imported one by one
- **Manrope:** variable font, self-hosted with Fontsource
- **Vitest** with **happy-dom** for the app tests, plus `fake-indexeddb` for the photo tests
- **ESLint 10 + typescript-eslint, Prettier**
- **GitHub Actions:** checks, build, HTML validation, Lighthouse CI, and GitHub Pages deployment

---

## 📁 Project Structure

```text
tripquest/
├── index.html            # app shell: metadata, theme before first paint, #app, dialog, toast
├── vite.config.ts        # build, base path (DEPLOY_BASE), and the PWA manifest
├── tsconfig.json         # TypeScript projects: tsconfig.app.json (src/) and tsconfig.node.json (tests, scripts, config)
├── src/
│   ├── main.ts           # entry point
│   ├── app/              # controller: workspace state and every user action
│   ├── core/             # Zod models, destinations and the sample trip, storage keys
│   ├── services/         # storage, accounts, photos (IndexedDB), live data, calendar
│   ├── features/         # maps, account dialog, destination search, travel tools, theme, PWA
│   ├── ui/               # views, dialogs, travel views, formatting, icons
│   └── styles/           # tokens, layout, components, dialogs, travel, responsive, print
├── public/               # logo, icons, destination photos, sitemap, social preview
├── tests/                # Vitest suites, including app tests in a simulated browser
├── scripts/              # verify-build.mjs: checks dist/ after every build
├── docs/                 # README screenshots, demo GIF, signatures
└── .github/              # CI workflow, Dependabot, html-validate and Lighthouse settings
```

---

## 🚀 Getting Started

### Run locally

Requires Node.js 24 (see `.nvmrc`) or 22.13+:

```bash
npm ci
npm run dev
```

Then open the address Vite prints (usually `http://localhost:5173`).

| Command              | Purpose                                                         |
| -------------------- | --------------------------------------------------------------- |
| `npm run dev`        | Development server with hot reload                              |
| `npm test`           | Run the test suite once                                         |
| `npm run test:watch` | Run the tests again on every change                             |
| `npm run check`      | Type check, ESLint, Prettier check, and tests                   |
| `npm run build`      | Type check, production build to `dist/`, and build verification |
| `npm run preview`    | Serve the production build (to try the PWA and offline mode)    |
| `npm run format`     | Format every file with Prettier                                 |

### CI & deployment

Every push and pull request runs [`ci.yml`](.github/workflows/ci.yml): `npm run check`, the production build with `DEPLOY_BASE=/tripquest/`, `html-validate` on the built page, and Lighthouse CI, which fails the run if Accessibility, Best Practices, or SEO drop below 95. Pushes to `main` that pass publish that same `dist/` folder to GitHub Pages. Dependabot opens one grouped update a month for minor and patch versions of the npm packages, a separate pull request for each major version, and one grouped update for the workflow's actions. TypeScript and Node types majors are skipped, for the reasons in `dependabot.yml`.

---

## 📸 Screenshots

<table>
  <tr>
    <td width="64%" valign="top"><img src="./docs/screenshots/desktop.png" alt="TripQuest planner on desktop: the Lisbon trip, its stats, the itinerary days, and the forecast" width="100%" /></td>
    <td width="18%" valign="top"><img src="./docs/screenshots/mobile.png" alt="TripQuest planner on mobile with the Lisbon trip hero" width="100%" /></td>
    <td width="18%" valign="top"><img src="./docs/screenshots/mobile-itinerary.png" alt="The first day's itinerary on mobile" width="100%" /></td>
  </tr>
</table>

<details>
  <summary>More views (budget, packing, activity form, Discover, entry dialog)</summary>
  <br />
  <img src="./docs/screenshots/page-budget.jpg" alt="Budget tab with categories, per-person figures, and the currency converter" width="49%" />
  <img src="./docs/screenshots/page-packing.jpg" alt="Packing tab with the checklist" width="49%" />
  <img src="./docs/screenshots/page-activity.jpg" alt="Activity form with day, time, category, cost, and an optional map location" width="49%" />
  <img src="./docs/screenshots/page-discover.jpg" alt="Discover page with destination cards" width="49%" />
  <img src="./docs/screenshots/page-entry.jpg" alt="Entry dialog: sign in, create a local account, or explore as a guest" width="49%" />
</details>

<details>
  <summary>Dark theme and mobile navigation</summary>
  <br />
  <img src="./docs/screenshots/dark-planner.jpg" alt="Planner in the dark theme" width="49%" />
  <img src="./docs/screenshots/mobile-budget.png" alt="Budget tab on mobile" width="24%" />
  <img src="./docs/screenshots/mobile-menu.png" alt="Navigation drawer on mobile" width="24%" />
</details>

---

## 🔭 Possible Improvements

- Add a backend with server-side accounts and sync, so a trip follows you across devices and can be shared with fellow travelers.
- Add browser end-to-end tests (for example Playwright) for the main planning flows in CI.
- Use a map tile provider with a production plan instead of the community OpenStreetMap tile servers.

---

## 🙏 Credits & License

- **Artwork:** The logo and app icons are my own design.
- **Photos:** The eight destination covers are from [Unsplash](https://unsplash.com/license) and were converted to WebP. Their sources are listed in [`public/image-sources.json`](public/image-sources.json) and in the app's About dialog.
- **Data:** Forecasts and city search by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, with location data from [GeoNames](https://www.geonames.org/). Reference exchange rates by [Frankfurter](https://frankfurter.dev/). Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL).
- **Font, icons & libraries:** Manrope (OFL 1.1, self-hosted with [Fontsource](https://fontsource.org/fonts/manrope)), Lucide (ISC), Leaflet (BSD-2-Clause), Zod (MIT).
- **License:** My own code is released under the [MIT License](LICENSE). Third-party assets above keep their own terms.

---

## 👤 About Me

<div align="center">

  <h3>NM Dev · Nitzan Mizrachi</h3>

  <p>
    <a href="https://nm-dev.com">
      <img src="https://img.shields.io/badge/Portfolio-Visit-FF5722?style=for-the-badge&logo=google-chrome&logoColor=white" alt="Visit my portfolio" />
    </a>
    <a href="https://www.linkedin.com/in/nitzan-mizrachi/">
      <img src="https://img.shields.io/badge/LinkedIn-Connect-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="Connect on LinkedIn" />
    </a>
    <a href="mailto:nitzanm23@gmail.com">
      <img src="https://img.shields.io/badge/Email-Contact-D14836?style=for-the-badge&logo=gmail&logoColor=white" alt="Contact by email" />
    </a>
    <a href="https://github.com/nitzanm23">
      <img src="https://img.shields.io/badge/GitHub-Profile-181717?style=for-the-badge&logo=github&logoColor=white" alt="View my GitHub profile" />
    </a>
  </p>

  <table align="center">
    <tr>
      <td align="center">
        <img src="./docs/branding/ascii-signature.png" alt="NM Dev ASCII signature" width="250" />
      </td>
      <td align="center">
        <img src="./docs/branding/handwritten-signature.png" alt="Nitzan Mizrachi handwritten signature" width="250" />
      </td>
    </tr>
  </table>

  <p><a href="#top">⬆ Back to top</a></p>

</div>
