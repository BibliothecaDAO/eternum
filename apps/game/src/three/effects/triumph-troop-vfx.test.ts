import { Group, Points } from "three";
import { describe, expect, it } from "vitest";

import {
  createTroopTriumphEffect,
  disposeTroopTriumphEffect,
  stepTroopTriumphEffect,
  subscribeTriumphTroopVfx,
  triggerTriumphTroopVfx,
  TRIUMPH_TROOP_VFX_DURATION_SECONDS,
} from "./triumph-troop-vfx";

describe("triumph troop VFX", () => {
  it("attaches sparks directly to the troop object with no ring mesh, pulses color, and disposes cleanly", () => {
    const troop = new Group();
    const effect = createTroopTriumphEffect(troop, "#336699", "#e0b469");
    expect(troop.children).toHaveLength(1);
    expect(troop.children[0]).toBeInstanceOf(Points);

    const mid = stepTroopTriumphEffect(effect, TRIUMPH_TROOP_VFX_DURATION_SECONDS / 2);
    expect(mid.done).toBe(false);
    expect(mid.tint.getHexString()).not.toBe("336699");

    const end = stepTroopTriumphEffect(effect, TRIUMPH_TROOP_VFX_DURATION_SECONDS);
    expect(end.done).toBe(true);
    disposeTroopTriumphEffect(effect);
    expect(troop.children).toHaveLength(0);
  });

  it("notifies and unsubscribes triumph VFX listeners", () => {
    const received: number[] = [];
    const unsubscribe = subscribeTriumphTroopVfx((aspectId) => received.push(aspectId));
    triggerTriumphTroopVfx(2);
    unsubscribe();
    triggerTriumphTroopVfx(3);
    expect(received).toEqual([2]);
  });
});
