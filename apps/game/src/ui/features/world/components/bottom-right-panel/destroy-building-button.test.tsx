// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DestroyBuildingButton } from "./destroy-building-button";
import { words } from "@/ui/design-system/kit/words";

let host: HTMLDivElement;
let root: Root;
const press = (label: string) =>
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click());
const draw = (onDestroy: () => void, busy = false) =>
  act(() => root.render(<DestroyBuildingButton busy={busy} onDestroy={onDestroy} />));

beforeEach(() => {
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

it("deletes the building on one press, asking nothing", () => {
  const destroy = vi.fn();
  draw(destroy);
  press(words.buildingPanel.delete);
  expect(destroy).toHaveBeenCalledTimes(1);
});

it("takes no press while a delete is on its way", () => {
  const destroy = vi.fn();
  draw(destroy, true);
  press(words.buildingPanel.delete);
  expect(destroy).not.toHaveBeenCalled();
});
