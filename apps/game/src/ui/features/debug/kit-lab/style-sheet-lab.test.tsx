import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import { AudioManager } from "@/audio/core/AudioManager";
import { ARMY_MANAGEMENT, CANCEL } from "@/ui/design-system/kit/words";
import { StyleSheetLab } from "./style-sheet-lab";

// The holdings samples need realm upgrade rules outside the confirmation example.
vi.mock("@/ui/features/world/hud/holdings", () => ({ HoldingsList: () => null, useHoldings: () => [] }));

it("focuses Cancel in the mounted style sheet confirm example", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const audio = vi.spyOn(AudioManager.getInstance(), "initialize").mockResolvedValue(undefined);
  try {
    await act(async () =>
      root.render(
        <MemoryRouter>
          <StyleSheetLab />
        </MemoryRouter>,
      ),
    );
    const dialog = host.querySelector('[role="alertdialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe(ARMY_MANAGEMENT.confirmDelete);
    expect(document.activeElement).toBe(dialog?.querySelector("button:first-child"));
    expect(document.activeElement?.textContent).toBe(CANCEL);
  } finally {
    act(() => root.unmount());
    host.remove();
    audio.mockRestore();
  }
});
