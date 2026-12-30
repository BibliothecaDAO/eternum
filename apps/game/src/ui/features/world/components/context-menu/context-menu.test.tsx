// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { SceneName } from "@/three/types/common";
import type { ContextMenuAction } from "@/types/context-menu";

import { ContextMenu } from "./context-menu";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useUIStore.getState().closeContextMenu();
});

const action = (label: string, rest: Partial<ContextMenuAction> = {}): ContextMenuAction => ({
  id: label,
  label,
  onSelect: vi.fn(),
  ...rest,
});

const press = (label: string) =>
  act(() =>
    [...host.querySelectorAll<HTMLButtonElement>(".ui-menu__item")]
      .find((item) => item.querySelector(".ui-menu__label")?.textContent === label)!
      .click(),
  );

it("stands inside the screen and closes on the order a player picks", () => {
  const attack = action("Attack");
  useUIStore.getState().openContextMenu({
    id: "realm",
    position: { x: window.innerWidth, y: 40 },
    scene: SceneName.WorldMap,
    actions: [attack, action("Defend")],
  });
  act(() => root.render(<ContextMenu />));
  const frame = host.querySelector<HTMLElement>(".ui-menu")!.parentElement!;
  expect(Number.parseFloat(frame.style.left) + Number.parseFloat(frame.style.width)).toBeLessThan(window.innerWidth);
  expect([...host.querySelectorAll(".ui-menu__label")].map((label) => label.textContent)).toEqual(["Attack", "Defend"]);

  press("Attack");
  expect(attack.onSelect).toHaveBeenCalledOnce();
  expect(useUIStore.getState().contextMenu).toBeNull();
});
