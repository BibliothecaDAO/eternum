import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useEntryStalled } from "./entry-stall";

const A_MINUTE_MS = 60_000;

const Probe = ({ progress }: { progress: string }) => <p>{String(useEntryStalled(progress))}</p>;

describe("an entry that stops moving", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("reads stalled once its progress has not changed for a minute, and moving again clears it", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<Probe progress="initial_sync:0" />));
    await act(async () => vi.advanceTimersByTime(A_MINUTE_MS - 1));
    expect(container.textContent).toBe("false");
    await act(async () => vi.advanceTimersByTime(1));
    expect(container.textContent).toBe("true");
    await act(async () => root.render(<Probe progress="wait_worldmap_ready:40" />));
    expect(container.textContent).toBe("false");
    await act(async () => vi.advanceTimersByTime(A_MINUTE_MS));
    expect(container.textContent).toBe("true");
    act(() => root.unmount());
  });
});
