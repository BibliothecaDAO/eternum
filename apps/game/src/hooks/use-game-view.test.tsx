import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { FigureRoll } from "@/three/ui/figure-roll";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import { useGameView } from "./use-game-view";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const Moving = ({ roll }: { roll: FigureRoll }) => {
  useGameView("labels", "frontier", () => column([]), roll);
  return null;
};

it("draws again each frame while its roll runs, and not once it has ended", () => {
  vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  standGameInterfaceInTestPage();
  const redraws = vi.spyOn(UiView.prototype, "invalidate");
  const roll = new FigureRoll(() => false);
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root.render(<Moving roll={roll} />));
  redraws.mockClear();
  act(() => roll.play("burst", performance.now(), 500));
  vi.advanceTimersByTime(400);
  expect(redraws.mock.calls.length).toBeGreaterThan(10);
  vi.advanceTimersByTime(200);
  redraws.mockClear();
  vi.advanceTimersByTime(1_000);
  expect(redraws).not.toHaveBeenCalled();
  act(() => root.unmount());
});
