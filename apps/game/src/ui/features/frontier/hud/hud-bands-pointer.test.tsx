import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { installHudSheet } from "@/ui/design-system/kit/hud-sheet-test-support";
import { words } from "@/ui/design-system/kit/words";
import { HudBands } from "./hud-bands";

let host: HTMLDivElement;
let root: Root;
let sheet: HTMLStyleElement;

beforeEach(() => {
  sheet = installHudSheet();
  sheet.sheet!.insertRule(".pointer-events-none { pointer-events: none; }", sheet.sheet!.cssRules.length);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  sheet.remove();
});

it("lets a control in the action band take the pointer in the HUD's bands, which pass it to the map", () => {
  const onPress = vi.fn();
  act(() =>
    root.render(
      <HudBands
        strip={null}
        action={
          <HudButton kind="quiet" onClick={onPress}>
            {words.cancel}
          </HudButton>
        }
      />,
    ),
  );
  const bar = [...host.querySelectorAll("button")].find((button) => button.textContent === words.cancel)!;
  expect(getComputedStyle(bar.closest("[aria-label='Frontier HUD']")!).pointerEvents).toBe("none");
  expect(getComputedStyle(bar).pointerEvents).toBe("auto");
  act(() => bar.click());
  expect(onPress).toHaveBeenCalledOnce();
});
