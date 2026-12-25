import { ActionType } from "@bibliothecadao/eternum";
import { expect, it } from "vitest";
import { resolveHighlightLayerPalette, resolveHoverVisualPalette } from "./worldmap-interaction-palette";

it("lights a foe under the pointer in the attack's own red, and any other order's tile in the pointer's colour", () => {
  const attack = resolveHighlightLayerPalette(ActionType.Attack);
  const onFoe = resolveHoverVisualPalette({ hasSelection: true, actionType: ActionType.Attack });
  expect([onFoe.baseColor, onFoe.rimColor]).toEqual([attack.routeColor, attack.endpointColor]);

  const atRest = resolveHoverVisualPalette({ hasSelection: false, actionType: ActionType.Attack });
  const onMove = resolveHoverVisualPalette({ hasSelection: true, actionType: ActionType.Move });
  expect([onMove.baseColor, onMove.rimColor]).toEqual([atRest.baseColor, atRest.rimColor]);
  expect(onMove.baseColor).not.toBe(onFoe.baseColor);
});
