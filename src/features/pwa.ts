/**
 * TripQuest: install and offline.
 *
 * Registers the service worker, asks before applying an update, and shows install help for each
 * browser.
 */

import { registerSW } from "virtual:pwa-register";
import { confirmDialog, openDialog } from "../ui/dialogs";

// --- State ---
let installEvent: BeforeInstallPromptEvent | null = null;

let notify: (
  message: string,
  action?: { label: string; run: () => void },
) => void;

// --- Service worker ---
/**
 * Listens for the install prompt and registers the service worker in production. Install and update
 * messages go through `callback`.
 */
export function setupPWA(callback: typeof notify): void {
  notify = callback;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event as BeforeInstallPromptEvent;
    refreshInstallLabel();
  });

  window.addEventListener("appinstalled", () => {
    installEvent = null;
    refreshInstallLabel();
    notify("TripQuest is ready for the road. App installed.");
  });

  if (import.meta.env.PROD) {
    const update = registerSW({
      onNeedRefresh() {
        notify(
          "A fresh version of TripQuest is ready. Save any edits before updating.",
          {
            label: "Update",
            run: () => {
              // The update reloads the page, and the shared dialog may hold an unsaved form
              if (document.querySelector("dialog[open]")) {
                notify("Close the open form first, then choose Update again.");
                return;
              }
              confirmDialog(
                "Update TripQuest now?",
                "TripQuest reloads to update. Save any unsaved notes or form edits first.",
                "Update now",
                () => void update(true),
              );
            },
          },
        );
      },
      onOfflineReady() {
        notify("Ready for the road. Saved plans can now open offline.");
      },
      onRegisterError() {
        notify(
          "Offline setup could not complete. Your saved trips are still available online.",
        );
      },
    });
  }
}

// --- Install ---
/**
 * Text for the install button: App installed, Install app, or Install help where the browser has no
 * install prompt.
 */
export function installLabel(): string {
  if (matchMedia("(display-mode: standalone)").matches) return "App installed";
  return installEvent ? "Install app" : "Install help";
}

/** Updates every install button on the page. */
function refreshInstallLabel(): void {
  const button = document.querySelector<HTMLElement>('[data-action="install"]');
  if (button) button.innerHTML = installLabel();
}

/** Shows the browser's install prompt, or install help for the user's browser. */
export async function installApp(): Promise<void> {
  if (matchMedia("(display-mode: standalone)").matches) {
    notify("You are already using the installed app.");
    return;
  }

  if (installEvent) {
    try {
      const event = installEvent;
      installEvent = null;
      await event.prompt();
      await event.userChoice;
      refreshInstallLabel();
    } catch {
      notify(
        "Installation could not start. Open Install help for browser instructions.",
      );
    }
    return;
  }

  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const macSafari =
    /Safari/.test(navigator.userAgent) &&
    !/Chrome|Chromium|Edg/.test(navigator.userAgent) &&
    /Mac/.test(navigator.platform);
  const steps = ios
    ? [
        "Open this site directly in Safari.",
        "Tap Share in the toolbar.",
        "Choose Add to Home Screen, then confirm Add.",
      ]
    : macSafari
      ? [
          "Open this site directly in Safari.",
          "On a supported macOS version, choose File, then Add to Dock.",
          "Confirm the app name and choose Add.",
        ]
      : [
          "Open this site directly in Chrome or Edge.",
          "Look for the install icon in the address bar, or open the browser menu and find Install app or Install this site as an app.",
          "Confirm Install. TripQuest opens in its own window and gets a shortcut on your device.",
        ];
  openDialog(
    "Take your plans with you.",
    "INSTALL TRIPQUEST",
    /* HTML */ `<p class="dialog-copy">
        Installation adds a shortcut and an app-style window. It does not create
        a server account or move your saved trips to another device.
      </p>
      <ol class="install-steps">
        ${steps.map((step) => /* HTML */ `<li>${step}</li>`).join("")}
      </ol>
      <div class="install-help">
        No install option? Use a normal browser window, allow the page to finish
        loading online, and try your browser menu. Browser version, device and
        this private site's sign-in gate can affect availability. A shortcut is
        optional; TripQuest also works in a browser tab.
      </div>
      <p class="dialog-copy">
        Offline use becomes available after the app reports that it is ready.
        New forecasts, currency rates and map tiles still require internet.
        Export a backup before clearing browser data.
      </p>`,
  );
}
