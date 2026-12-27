import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { words } from "@/ui/design-system/kit/words";

import { CHANGE_FELT_MS, ViewChange } from "./view-change";

it("says the view is changing once the change is felt, until the next one shows, and never over the game's own loading screen", async () => {
  vi.useFakeTimers();
  standGameInterfaceInTestPage();
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<ViewChange mode="frontier" />));
  const told = () => document.querySelector("[data-loading]")?.getAttribute("aria-label") ?? null;
  const show = (isLoadingScreenEnabled: boolean, showBlankOverlay: boolean) =>
    act(async () => useUIStore.setState({ isLoadingScreenEnabled, showBlankOverlay }));
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  try {
    await show(true, false);
    await pass(CHANGE_FELT_MS - 1);
    expect(told()).toBeNull();
    await pass(1);
    expect(told()).toBe(words.changingView);
    await show(false, false);
    expect(told()).toBeNull();
    await show(true, true);
    await pass(CHANGE_FELT_MS);
    expect(told()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    useUIStore.setState({ isLoadingScreenEnabled: false, showBlankOverlay: true });
    vi.useRealTimers();
  }
});
