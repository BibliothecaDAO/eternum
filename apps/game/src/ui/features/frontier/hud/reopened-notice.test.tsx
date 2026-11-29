import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { REOPENED_WORDS } from "@/ui/design-system/kit/words";
import { keepLeavingCause } from "@/utils/page-navigation";

import { REOPENED_NOTICE_MS, ReopenedNotice } from "./reopened-notice";

const render = async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<ReopenedNotice />));
  return { container, unmount: () => act(async () => root.unmount()) };
};

afterEach(() => {
  vi.useRealTimers();
});

it("tells why the game opened again by itself, goes by itself, and is told once", async () => {
  keepLeavingCause(window, "gpu-lost");
  vi.useFakeTimers();
  const first = await render();
  expect(first.container.textContent).toBe(REOPENED_WORDS["gpu-lost"]);
  await act(async () => vi.advanceTimersByTime(REOPENED_NOTICE_MS));
  expect(first.container.textContent).toBe("");
  await first.unmount();

  const again = await render();
  expect(again.container.textContent).toBe("");
  await again.unmount();
});
