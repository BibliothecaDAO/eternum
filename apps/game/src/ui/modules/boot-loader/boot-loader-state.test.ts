import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setBootDocumentState } from "./boot-loader-state";

describe("boot-loader-state", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.dataset.bootState = "booting";
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    document.documentElement.removeAttribute("data-boot-state");
  });

  it("updates the document boot state immediately", () => {
    setBootDocumentState("react-mounted");
    expect(document.documentElement.dataset.bootState).toBe("react-mounted");
  });
});
