import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const device = vi.hoisted(() => ({ state: "off" as "off" | "on" | "install" | "blocked", toggle: vi.fn() }));
const account = vi.hoisted(() => ({
  save: vi.fn(),
  install: vi.fn(),
  choices: {} as Record<string, boolean>,
  read: "ready" as "ready" | "error",
}));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session: { user: { realmsId: "0x7" } } }),
  notificationOwnerOf: () => "0x7",
  identityClient: { addOpeningProgress: (additions: { seen?: string[] }) => service.add(additions) },
}));
vi.mock("@/hooks/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({
    status: account.read,
    saved: account.read === "ready" ? { choices: account.choices, revision: 1, owner: "0x7" } : null,
    save: account.save,
  }),
}));
vi.mock("@/shell/profile/this-device", () => ({ useThisDevice: () => device }));
vi.mock("@/pwa/install-state", () => ({ useInstall: () => ({ install: account.install }) }));

import { accountAnswers, leaveThePage } from "@/shell/standing-prompts-fixture";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { alertGroups } from "@/shell/profile/alert-settings";
import { useAttackSeen } from "@/shell/profile/alerts-ask";
import { AlertsPopup, AttackAlertsPopup } from "./alerts-popup";
import { words } from "@/ui/design-system/kit/words";
import { listedKinds } from "@bibliothecadao/notifications";

let service = accountAnswers();
const brings = () => words.alertsPopup.brings(alertGroups({}).map((group) => group.label));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  standGameInterfaceInTestPage();
  service = accountAnswers();
  device.state = "off";
  useAttackSeen.setState({ seen: false });
  device.toggle.mockClear();
  account.save.mockClear();
  account.install.mockClear();
  account.choices = {};
  account.read = "ready";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  await leaveThePage("another");
});

/** What the popup shows: its title, its lines and its buttons; null while it is closed. */
const read = () => {
  const card = document.body.querySelector("[role='dialog']");
  return (
    card && {
      title: card.getAttribute("aria-label"),
      lines: [...card.querySelectorAll("h2, [data-message-line]")].map((line) => line.textContent),
      buttons: [...card.querySelectorAll("button")].map(
        (button) => button.getAttribute("aria-label") ?? button.textContent,
      ),
    }
  );
};
const draw = async (clear: boolean) => {
  await act(async () => root.render(<AlertsPopup clear={clear} />));
  await act(async () => {});
  return read();
};
const open = async (clear = true, device: "same" | "another" = "same") => {
  await act(async () => root.unmount());
  await leaveThePage(device);
  root = createRoot(container);
  return draw(clear);
};
const button = (label: string) =>
  [...document.body.querySelectorAll("button")].find(
    (candidate) => (candidate.getAttribute("aria-label") ?? candidate.textContent) === label,
  );
const press = async (label: string) => {
  await act(async () => button(label)!.click());
};
const key = async (name: string, shiftKey = false) => {
  await act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true }));
  });
};

it("opens once the map is clear, saying which groups of alerts it brings, with Not now and Turn on alerts", async () => {
  expect(await open(false)).toBeNull();
  expect(await open()).toEqual({
    title: "Know when to come back",
    lines: ["Know when to come back", brings()],
    buttons: ["Not now", "Turn on alerts"],
  });
  expect([...service.seen]).toEqual(["alerts-popup"]);
});

it("asks an account once: after Not now it stays closed on this device and on another", async () => {
  expect(await open()).not.toBeNull();
  await press("Not now");
  expect(read()).toBeNull();
  expect(await open()).toBeNull();
  expect(await open(true, "another")).toBeNull();
});

it("does not come back when the game is opened again with the popup left unanswered", async () => {
  expect(await open()).not.toBeNull();
  expect(await open()).toBeNull();
  expect(await open(true, "another")).toBeNull();
});

it("stays closed on a device that cannot read what the account answered", async () => {
  service.down = true;
  expect(await open()).toBeNull();
});

it("turns this device on in the tap, leaves the chosen kinds as they are, and closes", async () => {
  await open();
  await press(words.alertsPopup.turnOn);
  expect(device.toggle).toHaveBeenCalledOnce();
  expect(account.save).not.toHaveBeenCalled();
  expect(read()).toBeNull();
});

const allOff = () => Object.fromEntries(listedKinds().map((kind) => [kind, false]));

it("turns every alert back on for an account that had all of them off, with the device", async () => {
  account.choices = allOff();
  await open();
  await press(words.alertsPopup.turnOn);
  expect(device.toggle).toHaveBeenCalledOnce();
  expect(account.save).toHaveBeenCalledWith({
    "guard-attacked": true,
    "guard-fell": true,
    "aspect-site-attacked": true,
    "site-lost": true,
    "day-open": true,
    "army-rested": true,
    "site-vulnerable": true,
    "direct-message": true,
    mention: true,
  });
});

it("turns the attack alerts on for an account that had all of them off, and leaves the rest off", async () => {
  account.choices = allOff();
  await act(async () => root.render(<AttackAlertsPopup clear />));
  await act(async () => useAttackSeen.getState().see());
  await act(async () => {});
  await press(words.alertsPopup.turnOn);
  expect(device.toggle).toHaveBeenCalledOnce();
  expect(account.save).toHaveBeenCalledWith({
    "guard-attacked": true,
    "guard-fell": true,
    "aspect-site-attacked": true,
    "site-lost": true,
    "day-open": false,
    "army-rested": false,
    "site-vulnerable": false,
    "direct-message": false,
    mention: false,
  });
});

it("waits to ask until the account's choices are read, so its yes can turn them on", async () => {
  account.read = "error";
  expect(await open()).toBeNull();
  expect([...service.seen]).toEqual([]);
});

it("tells an iPhone's browser to install first, and its button installs", async () => {
  device.state = "install";
  expect(await open()).toEqual({
    title: "Know when to come back",
    lines: ["Know when to come back", brings(), "On an iPhone, alerts need Realms on your Home Screen first."],
    buttons: ["Not now", "Add to Home Screen"],
  });
  await press(words.addToHomeScreen);
  expect(account.install).toHaveBeenCalledOnce();
  expect(device.toggle).not.toHaveBeenCalled();
});

it("asks nothing of a device that gets the push already, or that blocked alerts, and spends nothing", async () => {
  device.state = "on";
  expect(await open()).toBeNull();
  device.state = "blocked";
  expect(await open()).toBeNull();
  expect(service.seen.size).toBe(0);
});

it("gives the screen back when the map stops being clear, and does not come back", async () => {
  expect(await draw(true)).not.toBeNull();
  // A day's end takes the screen, or the player leaves their own map.
  expect(await draw(false)).toBeNull();
  expect(await draw(true)).toBeNull();
});

it("holds the keyboard: focus moves into it, Tab goes round its two buttons, the HUD behind is inert, and focus returns", async () => {
  const hud = document.createElement("button");
  hud.textContent = "Season";
  document.body.append(hud);
  hud.focus();
  try {
    await draw(true);
    const dialog = document.body.querySelector("[role='dialog']")!;
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(hud.closest("[inert]")).not.toBeNull();
    button(words.alertsPopup.turnOn)!.focus();
    await key("Tab");
    expect(document.activeElement).toBe(button("Not now"));
    await key("Tab", true);
    expect(document.activeElement).toBe(button(words.alertsPopup.turnOn));
    await press("Not now");
    expect(read()).toBeNull();
    expect(hud.closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(hud);
  } finally {
    hud.remove();
  }
});

it("takes Escape as Not now: it closes", async () => {
  await draw(true);
  await key("Escape");
  expect(read()).toBeNull();
  expect(await open()).toBeNull();
});

it("asks for attack alerts once, only after the first attack seen while this device is off", async () => {
  await act(async () => root.render(<AttackAlertsPopup clear />));
  await act(async () => {});
  expect(read()).toBeNull();
  await act(async () => useAttackSeen.getState().see());
  await act(async () => {});
  expect(read()).toEqual({
    title: words.attackAlertsAsk.title,
    lines: [words.attackAlertsAsk.title, words.attackAlertsAsk.line],
    buttons: ["Not now", words.alertsPopup.turnOn],
  });
  await press(words.alertsPopup.turnOn);
  expect(device.toggle).toHaveBeenCalledOnce();
  expect([...service.seen]).toEqual(["attack-alerts"]);
  await act(async () => root.unmount());
  await leaveThePage("same");
  root = createRoot(container);
  await act(async () => root.render(<AttackAlertsPopup clear />));
  await act(async () => {});
  expect(read()).toBeNull();
});
