import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

const THIS_DEVICE = "0xd0e5";
const read = vi.hoisted(() => ({ devices: [] as string[] }));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
  getOrCreateDeviceKey: () => ({ publicKey: "0xd0e5" }),
  readAccountDevices: async () => read.devices,
}));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  openDirectoryShard: async () => ({ rpcUrl: "https://rpc.test", chainId: "0x1" }),
}));
vi.mock("@/utils/shard-rpc-provider", () => ({
  getShardRpcProvider: () => ({ callContract: async () => ["0x8"] }),
}));
const approveDeviceChange = vi.hoisted(() => vi.fn<(change: { deviceKey: string }) => Promise<string[]>>());
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  identityClient: { approveDeviceChange },
}));
vi.mock("../herald", () => ({ useRealmsPlayer: () => ({ data: "0x7", isError: false }) }));

import { DevicesCard } from "./devices-page";

beforeEach(() => {
  approveDeviceChange.mockReset();
});

const openDevices = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<DevicesCard />));
  await vi.waitFor(() => expect(container.textContent).toContain(words.profile.thisDevice));
  return {
    text: () => container.textContent ?? "",
    removals: () => buttonsNamed(container, words.profile.remove),
    tryAgain: () => buttonsNamed(container, words.tryAgain)[0]!,
    press: async (button: HTMLElement) => act(async () => button.click()),
    close: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
};
const buttonsNamed = (within: ParentNode, name: string) =>
  [...within.querySelectorAll("button")].filter((button) => button.textContent === name);
const dialogRemove = () => buttonsNamed(document.body.querySelector('[role="dialog"]')!, words.profile.remove)[0]!;

it("names a device the account has not taken as not added, beside the devices it has", async () => {
  read.devices = ["0xbeef"];
  const page = await openDevices();
  expect(page.text()).toContain(`${words.profile.thisDevice}${words.profile.notAdded}`);
  expect(page.removals()).toHaveLength(1);
  await page.close();
});

it("lists this device once, and the others with Remove, once the account took it", async () => {
  read.devices = [THIS_DEVICE, "0xbeef"];
  const page = await openDevices();
  expect(page.text().split(words.profile.thisDevice)).toHaveLength(2);
  expect(page.text()).not.toContain(words.profile.notAdded);
  expect(page.removals()).toHaveLength(1);
  await page.close();
});

it("removes a device from a ninth device the full account refused", async () => {
  read.devices = ["0xa1", "0xa2", "0xa3", "0xa4", "0xa5", "0xa6", "0xa7", "0xa8"];
  approveDeviceChange.mockImplementation(async ({ deviceKey }) => {
    read.devices = read.devices.filter((device) => device !== deviceKey);
    return ["0x5", "0x6"];
  });
  const page = await openDevices();
  await page.press(page.removals()[0]!);
  await page.press(dialogRemove());
  await vi.waitFor(() => expect(page.removals()).toHaveLength(7));
  expect(approveDeviceChange.mock.calls).toEqual([
    [{ chainId: "0x1", account: "0x7", action: "REVOKE", deviceKey: "0xa1", counter: 9 }],
  ]);
  expect(page.text()).toContain(words.profile.notAdded);
  await page.close();
});

it("sends a failed removal again when the player presses Try again", async () => {
  read.devices = ["0xa1", "0xa2"];
  approveDeviceChange.mockRejectedValueOnce(new Error("value_service_unavailable"));
  const page = await openDevices();
  await page.press(page.removals()[0]!);
  await page.press(dialogRemove());
  await vi.waitFor(() => expect(page.text()).toContain(failureLine("devices")));
  expect(page.removals()).toHaveLength(2);
  approveDeviceChange.mockImplementationOnce(async ({ deviceKey }) => {
    read.devices = read.devices.filter((device) => device !== deviceKey);
    return ["0x5", "0x6"];
  });
  await page.press(page.tryAgain());
  await vi.waitFor(() => expect(page.removals()).toHaveLength(1));
  expect(approveDeviceChange.mock.calls.map(([change]) => change.deviceKey)).toEqual(["0xa1", "0xa1"]);
  expect(page.text()).not.toContain(failureLine("devices"));
  await page.close();
});

it("closes the question before removing a device on the system back, staying on Settings", async () => {
  read.devices = [THIS_DEVICE, "0xbeef"];
  const previous = window.location.href;
  window.history.replaceState({}, "", "/profile");
  window.history.pushState({}, "", "/profile/settings");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const asking = () => document.body.querySelector('[role="dialog"]') !== null;
  try {
    await act(async () => root.render(<DevicesCard />));
    const remove = await vi.waitFor(() => {
      const button = [...container.querySelectorAll("button")].find((each) => each.textContent === "Remove");
      expect(button).toBeDefined();
      return button!;
    });
    await act(async () => remove.click());
    await vi.waitFor(() => expect(asking()).toBe(true));
    await act(async () => window.history.back());
    await vi.waitFor(() => expect([window.location.pathname, asking()]).toEqual(["/profile/settings", false]));
    // Nothing was removed, and the page's own back leads to the page before.
    expect(container.textContent).toContain("Remove");
    await act(async () => window.history.back());
    await vi.waitFor(() => expect(window.location.pathname).toBe("/profile"));
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState({}, "", previous);
  }
});
