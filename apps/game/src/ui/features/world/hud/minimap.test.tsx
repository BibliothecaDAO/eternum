// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

// What the minimap draws is not this test's business, only whether the HUD shows it.
vi.mock("@/ui/features/world/components/bottom-right-panel", () => ({
  useMinimapReading: () => ({
    tiles: [],
    isLoading: false,
    cameraTargetHex: null,
    selectedHex: null,
  }),
}));
vi.mock("@/ui/features/world/components/bottom-right-panel/hex-minimap", () => ({
  HexMinimap: () => <svg data-minimap />,
}));

import { MINIMAP_WORDS } from "@/ui/design-system/kit/words";
import { HudMinimap } from "./minimap";

const view = (scene: "map" | "hex") =>
  act(() => {
    window.history.pushState({}, "", `/g/0xa/3/${scene}`);
    window.dispatchEvent(new Event("urlChanged"));
  });

const host = document.createElement("div");
const root = createRoot(host);
afterEach(() => act(() => root.render(null)));

it("draws the minimap on the world map, and no empty panel in the realm view", () => {
  view("map");
  act(() => root.render(<HudMinimap />));
  expect(host.querySelector("[data-minimap]")).not.toBeNull();
  view("hex");
  expect(host.innerHTML).toBe("");
  view("map");
  expect(host.querySelector("[data-minimap]")).not.toBeNull();
});

it("hides the minimap from its corner, shows it again from the button left in its place, and remembers the choice", () => {
  view("map");
  act(() => root.render(<HudMinimap />));
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${MINIMAP_WORDS.hide}"]`)!.click());
  expect(host.querySelector("[data-minimap]")).toBeNull();
  expect(JSON.parse(localStorage.getItem("eternum-world-appearance")!).state.minimap).toBe(false);
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${MINIMAP_WORDS.show}"]`)!.click());
  expect(host.querySelector("[data-minimap]")).not.toBeNull();
  expect(JSON.parse(localStorage.getItem("eternum-world-appearance")!).state.minimap).toBe(true);
});
