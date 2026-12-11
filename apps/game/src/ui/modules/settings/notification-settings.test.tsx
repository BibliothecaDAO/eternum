import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  getNotificationPreferences: vi.fn(),
  saveNotificationPreferences: vi.fn(),
}));
const device = vi.hoisted(() => ({
  state: "unavailable",
  failure: null as "brave-push-off" | "failed" | null,
  toggle: vi.fn(),
}));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session: { user: { realmsId: "0x7" } } }),
  notificationOwnerOf: () => "0x7",
  identityClient: client,
}));
vi.mock("@/shell/profile/this-device", () => ({ useThisDevice: () => device }));

import { useNotificationPreferenceStore } from "@/hooks/use-notification-preferences";

import { sharedWords } from "@bibliothecadao/types";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { NotificationSettings } from "./notification-settings";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  useNotificationPreferenceStore.setState({ owner: undefined, status: "loading", saved: null, error: null });
  client.getNotificationPreferences.mockReset();
  client.saveNotificationPreferences.mockReset();
  Object.assign(device, { state: "unavailable", failure: null });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const RESTED = sharedWords.alerts.settings["army-rested"];
const rested = () =>
  [...host.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(
    (control) => control.getAttribute("aria-label") === RESTED,
  )!;
const isOn = () => rested().getAttribute("aria-checked") === "true";
const tryAgain = () => [...host.querySelectorAll("button")].find((button) => button.textContent === words.tryAgain);
const failures = () => [...host.querySelectorAll('[role="alert"]')].map((notice) => notice.textContent);
const UNAVAILABLE = failureLine("notifications");
const notices = () => [...host.querySelectorAll('[role="alert"], [role="status"]')].map((notice) => notice.textContent);
const fold = () =>
  [...host.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find(
    (button) => button.textContent === words.alertSettings.fold,
  )!;
const render = () => act(async () => root.render(<NotificationSettings />));

it("offers Try again on a failed read, recovers to the saved choices on it, then saves the next switch pressed", async () => {
  device.state = "on";
  client.getNotificationPreferences
    .mockRejectedValueOnce(new Error("temporary failure"))
    .mockResolvedValueOnce({ owner: "0x7", choices: { "army-rested": false }, revision: 3 });
  client.saveNotificationPreferences.mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 4 });
  await act(async () => root.render(<NotificationSettings />));

  expect(failures()).toEqual([`${UNAVAILABLE}${words.tryAgain}`]);
  expect(rested().disabled).toBe(true);

  await act(async () => tryAgain()!.click());
  expect(client.getNotificationPreferences).toHaveBeenCalledTimes(2);
  expect(failures()).toEqual([]);
  expect(rested().disabled).toBe(false);
  expect(isOn()).toBe(false);

  await act(async () => rested().click());
  expect(client.saveNotificationPreferences).toHaveBeenCalledWith({
    owner: "0x7",
    choices: { "army-rested": true },
    revision: 3,
  });
  expect(isOn()).toBe(true);
});

it("offers Try again on a failed save, and reads the saved choices back on it", async () => {
  device.state = "on";
  client.getNotificationPreferences
    .mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 })
    .mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 });
  client.saveNotificationPreferences.mockRejectedValueOnce(new Error("temporary failure"));
  await act(async () => root.render(<NotificationSettings />));

  await act(async () => rested().click());
  expect(failures()).toEqual([`${UNAVAILABLE}${words.tryAgain}`]);

  await act(async () => tryAgain()!.click());
  expect(failures()).toEqual([]);
  expect(isOn()).toBe(true);
});

it("names a device failure without Try again: the switches still read and save", async () => {
  client.getNotificationPreferences.mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 });
  device.state = "on";
  device.failure = "failed";
  await act(async () => root.render(<NotificationSettings />));

  expect(failures()).toEqual([UNAVAILABLE]);
  expect(tryAgain()).toBeUndefined();
  expect(rested().disabled).toBe(false);
});

it("tells a Brave player which Brave setting stops alerts when Brave refused to turn this device on", async () => {
  client.getNotificationPreferences.mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 });
  Object.assign(device, { state: "off", failure: "brave-push-off" });
  await render();

  expect(notices()).toEqual([words.profile.bravePushOff]);
});

it("keeps the alert list folded under This device while the device is off, and opens it on a tap", async () => {
  client.getNotificationPreferences.mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 });
  device.state = "off";
  await render();

  expect(fold().getAttribute("aria-expanded")).toBe("false");
  expect(rested()).toBeUndefined();

  await act(async () => fold().click());
  expect(fold().getAttribute("aria-expanded")).toBe("true");
  expect(isOn()).toBe(true);
});

it("opens the alert list once the player turns this device on", async () => {
  client.getNotificationPreferences.mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 });
  device.state = "off";
  await render();
  expect(rested()).toBeUndefined();

  device.state = "on";
  await render();
  expect(fold().getAttribute("aria-expanded")).toBe("true");
  expect(isOn()).toBe(true);
});

it("says a blocked device once, even when its last try failed", async () => {
  client.getNotificationPreferences.mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 });
  Object.assign(device, { state: "blocked", failure: "failed" });
  await render();

  expect(notices()).toEqual([words.profile.blockedLine]);
});

it("keeps Try again for the account's choices beside a blocked device's one notice", async () => {
  client.getNotificationPreferences
    .mockRejectedValueOnce(new Error("temporary failure"))
    .mockResolvedValueOnce({ owner: "0x7", choices: {}, revision: 1 });
  Object.assign(device, { state: "blocked", failure: "failed" });
  await render();

  expect(notices()).toEqual([words.profile.blockedLine, `${UNAVAILABLE}${words.tryAgain}`]);
  await act(async () => tryAgain()!.click());
  expect(notices()).toEqual([words.profile.blockedLine]);
});
