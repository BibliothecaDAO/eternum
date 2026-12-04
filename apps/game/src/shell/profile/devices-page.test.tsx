import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PROFILE_WORDS } from "@/ui/design-system/kit/words";

const THIS_DEVICE = "0xd0e5";
// The shards' device events, as read right after signing in: this device's registration has not reached them yet.
const read = vi.hoisted(() => ({ devices: [] as string[] }));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
  getOrCreateDeviceKey: () => ({ publicKey: "0xd0e5" }),
  readAccountDevices: async () => read.devices,
}));
vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  openDirectoryShard: async () => ({ rpcUrl: "https://rpc.test" }),
}));
vi.mock("../herald", () => ({ useRealmsPlayer: () => ({ data: "0x7", isError: false }) }));

import { DevicesCard } from "./devices-page";

const rows = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<DevicesCard realmsId="0x7" />));
  await vi.waitFor(() => expect(container.textContent).toContain(PROFILE_WORDS.thisDevice));
  const text = container.textContent;
  await act(async () => root.unmount());
  container.remove();
  return { text };
};

it("lists this device among the account's devices right after signing in, before the shards record it (qa-app-1 P3-5)", async () => {
  read.devices = [];
  expect((await rows()).text).toContain("This device");
});

it("lists this device once, and the others with Remove, once the shards record it", async () => {
  read.devices = [THIS_DEVICE, "0xbeef"];
  const { text } = await rows();
  expect(text?.match(/This device/g)).toHaveLength(1);
  expect(text).toContain("Remove");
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
    await act(async () => root.render(<DevicesCard realmsId="0x7" />));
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
