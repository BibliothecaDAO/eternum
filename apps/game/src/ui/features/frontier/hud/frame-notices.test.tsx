import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { useAlertsAttention } from "@/pwa/alerts-attention";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { words } from "@/ui/design-system/kit/words";
import * as pageNavigations from "@/utils/page-navigation";

import { FrameNotices, REOPENED_NOTICE_MS } from "./frame-notices";

const render = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <DrawnSheet place="notice" />
        <FrameNotices />
      </>,
    ),
  );
  return { container, unmount: () => act(async () => root.unmount()) };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => usePlayRouteReadinessStore.setState({ sceneFailure: null }));
});

it("tells why the game opened again by itself, goes by itself, and is told once", async () => {
  vi.spyOn(pageNavigations, "unaskedReopen").mockReturnValue("gpu-lost");
  vi.useFakeTimers();
  const first = await render();
  expect(seenText(first.container)).toBe(words.reopened["gpu-lost"]);
  await act(async () => vi.advanceTimersByTime(REOPENED_NOTICE_MS));
  expect(seenText(first.container)).toBe("");
  await first.unmount();

  const again = await render();
  expect(seenText(again.container)).toBe("");
  await again.unmount();
});

it.each([
  ["map", words.doorway.mapNotDrawn],
  ["hex", words.doorway.realmNotDrawn],
] as const)("says the %s view did not load, and loads the page again when asked", async (scene, line) => {
  const reload = vi.spyOn(pageNavigations.pageNavigation, "reload").mockImplementation(() => {});
  usePlayRouteReadinessStore.setState({ sceneFailure: { scene, error: new Error("not drawn") } });
  const { container, unmount } = await render();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(line);
  act(() => buttonSeen(container, words.tryAgain)!.click());
  expect(reload).toHaveBeenCalledOnce();
  await unmount();
});

it("says the alerts of an account that left are still on, and turns them off again when asked", async () => {
  const retry = vi.fn();
  const { container, unmount } = await render();
  await act(async () => useAlertsAttention.setState({ retry }));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(words.notificationAttention);
  act(() => buttonSeen(container, words.retry)!.click());
  expect(retry).toHaveBeenCalledOnce();
  await act(async () => useAlertsAttention.setState({ retry: null }));
  expect(seenText(container)).toBe("");
  await unmount();
});
