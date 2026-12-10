import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { listedKinds, NOTIFICATION_KINDS, pushesKind } from "@bibliothecadao/notifications";
import { sharedWords } from "@bibliothecadao/types";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session: { user: { realmsId: "0x7" } } }),
  notificationOwnerOf: () => "0x7",
  identityClient: { getPushConfiguration: async () => ({ enabled: false }) },
}));
vi.mock("@/hooks/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({
    status: "ready",
    saved: { choices: { "army-rested": false, mention: true }, revision: 1, owner: "0x7" },
    save,
    reload: vi.fn(),
  }),
}));

import { nonEmpty } from "@/testing/non-empty";
import { alertGroups } from "./alert-settings";
import { NotificationsCard } from "./notifications";

const switches = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLButtonElement>('[role="switch"]')].map((control) => ({
    label: control.getAttribute("aria-label"),
    on: control.getAttribute("aria-checked") === "true",
    control,
  }));

it("lists This device first, then one switch per listed kind under its group, lit from the saved choices", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<NotificationsCard />));
  try {
    const shown = switches(container);
    const kinds = listedKinds();
    expect(shown.map((row) => row.label)).toEqual([
      expect.stringMatching(/./),
      ...kinds.map((kind) => sharedWords.alerts.settings[kind]),
    ]);
    const rested = shown.find((row) => row.label === sharedWords.alerts.settings["army-rested"])!;
    expect(rested.on).toBe(false);
    expect(shown.find((row) => row.label === sharedWords.alerts.settings["guard-attacked"])!.on).toBe(true);
    for (const group of nonEmpty(alertGroups({}))) expect(container.textContent).toContain(group.label);
    await act(async () => rested.control.click());
    expect(save).toHaveBeenCalledWith({ "army-rested": true, mention: true });
  } finally {
    await act(async () => root.unmount());
  }
});

it("groups every listed kind exactly once and hides the kinds no Frontier event sends", () => {
  const rows = alertGroups({}).flatMap((group) => group.rows.map((row) => row.kind));
  expect(rows.toSorted()).toEqual(listedKinds().toSorted());
  expect(rows).not.toContain("deliveries");
  expect(NOTIFICATION_KINDS).toContain("deliveries");
});

it("shows each switch as the server reads the same choices", () => {
  const choices = { "guard-attacked": false, deliveries: true };
  for (const row of nonEmpty(alertGroups(choices).flatMap((group) => group.rows)))
    expect(row.on, row.kind).toBe(pushesKind(choices, row.kind));
});
