import { expect, it } from "vitest";

import type { DockArmy } from "../hud/dock-armies";
import { staminaRefillPress } from "./held-item-press";

const army = (over: Partial<Pick<DockArmy, "stamina" | "nextRefill" | "ethereal">> = {}) => ({
  stamina: { current: 10, max: 150, perExplore: 20 },
  nextRefill: 120,
  ethereal: undefined,
  ...over,
});

it("offers the shop only to an army that cannot pay for one more tile", () => {
  const sold = { useItem: true, shop: true };
  const at = (current: number) => army({ stamina: { current, max: 240, perExplore: 20 } });
  expect([220, 20, 19].map((current) => staminaRefillPress(at(current), sold, 0))).toEqual([
    null,
    null,
    { action: "shop", held: 0 },
  ]);
  expect(staminaRefillPress(at(220), sold, 1)).toEqual({ action: "use", held: 1 });
});

it("offers Refill to use one held or to buy one, never in the Deep, on a full bar or while the count is unknown", () => {
  const sold = { useItem: true, shop: true };
  expect(staminaRefillPress(army(), sold, 2)?.action).toBe("use");
  expect(staminaRefillPress(army(), sold, 0)?.action).toBe("shop");
  expect(staminaRefillPress(army(), { useItem: true, shop: false }, 0)).toBeNull();
  expect(staminaRefillPress(army(), { useItem: true, shop: false }, 1)?.action).toBe("use");
  expect(staminaRefillPress(army(), sold, undefined)).toBeNull();
  expect(staminaRefillPress(army({ ethereal: 3 }), sold, 2)).toBeNull();
  expect(staminaRefillPress(army({ nextRefill: 0 }), sold, 2)).toBeNull();
  expect(staminaRefillPress(army({ nextRefill: undefined }), sold, 2)).toBeNull();
  expect(staminaRefillPress(army({ nextRefill: 1 }), sold, 1)?.action).toBe("use");
});
