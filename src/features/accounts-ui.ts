/**
 * TripQuest: account dialog.
 *
 * The entry dialog: sign in, register, or continue as a guest. Closing it never chooses for the
 * user.
 */

import { z } from "zod";
import {
  guest,
  loginAccount,
  registerAccount,
  rememberIdentity,
  type Identity,
} from "../services/accounts";
import { openDialog, closeDialog, showError } from "../ui/dialogs";
import { asset } from "../ui/format";

/**
 * Opens the entry dialog (sign in, register, or guest) and calls `onActivate` with the chosen
 * identity. A required dialog cannot be dismissed.
 */
export function showAccountDialog(
  onActivate: (identity: Identity) => void,
  signup = false,
  required = false,
): void {
  const d = openDialog(
    signup ? "Your next chapter starts here." : "Welcome back, explorer.",
    "LOCAL ACCOUNTS",
    /* HTML */ `<div class="auth-brand">
        <img
          src="${asset("brand/logo.svg")}"
          width="230"
          height="43"
          alt="TripQuest"
        />
      </div>
      <p class="auth-description">
        Create a local account to keep your trips separate on this browser. No
        server, email verification or cloud sync.
      </p>
      <form id="auth-form">
        ${signup ? '<label>Your name<input name="name" autocomplete="name" maxlength="50" required></label>' : ""}<label
          >Email<input
            name="email"
            type="email"
            autocomplete="username"
            maxlength="200"
            required /></label
        ><label
          >Password<input
            name="password"
            type="password"
            autocomplete="${signup ? "new-password" : "current-password"}"
            minlength="8"
            maxlength="128"
            required /></label
        ><label class="remember-field"
          ><input type="checkbox" name="remember" />Remember me on this device
          for 7 days</label
        >
        <p id="form-error" class="form-error" role="alert" tabindex="-1"></p>
        <button type="submit" class="button primary full">
          ${signup ? "Create local account" : "Sign in locally"}
        </button>
      </form>
      <div class="auth-divider"><span>or</span></div>
      <button class="button outline full" id="continue-guest">
        Explore as a guest</button
      ><button class="text-button full" id="switch-auth">
        ${signup ? "Already registered here? Sign in" : "New here? Create a local account"}
      </button>
      <p class="auth-note">
        Local sign-in is a portfolio demonstration. Anyone controlling this
        browser can access or alter local data. Use a password you do not use
        elsewhere.
      </p>`,
    false,
    { dismissible: !required },
  );
  d.querySelector<HTMLFormElement>("#auth-form")!.onsubmit = (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement,
      data = new FormData(form),
      button = form.querySelector<HTMLButtonElement>("button")!;
    button.disabled = true;
    const action = signup
      ? registerAccount(
          String(data.get("name")),
          String(data.get("email")),
          String(data.get("password")),
        )
      : loginAccount(String(data.get("email")), String(data.get("password")));
    void action
      .then((identity) => {
        if (!d.open || !form.isConnected) return;
        rememberIdentity(identity, data.get("remember") === "on");
        closeDialog();
        onActivate(identity);
      })
      .catch((error) => {
        if (!form.isConnected || !d.open) return;
        showError(
          error instanceof z.ZodError
            ? error.issues[0]!.message
            : error instanceof Error
              ? error.message
              : "Local sign-in is unavailable.",
        );
      })
      .finally(() => {
        button.disabled = false;
      });
  };

  d.querySelector("#switch-auth")!.addEventListener("click", () =>
    showAccountDialog(onActivate, !signup, required),
  );
  d.querySelector("#continue-guest")!.addEventListener("click", () => {
    try {
      rememberIdentity(guest, false);
    } catch {
      /* Explicit guest access still works without session persistence. */
    }
    closeDialog();
    onActivate(guest);
  });
}
