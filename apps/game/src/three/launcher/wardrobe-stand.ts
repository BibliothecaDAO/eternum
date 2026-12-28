import { TroopType } from "@bibliothecadao/types";

import { SHOWN_CASTLE_ORDER } from "./castle-model";
import { beside, HOME_ISLES, spotOf } from "./home-isles";
import type { WardrobeStand } from "./skins";
import { SKINS_FRAMES } from "./skins-stand";

const { Knight, Archer, Paladin } = TroopType;

const STANDS = {
  desktop: { castle: 2.3, troops: 2, knight: [-1.25, 3.5], paladin: [-2.75, 1.9], archer: [1.75, 2.9] },
  phone: { castle: 1.85, troops: 2.1, knight: [-0.4, 2.5], paladin: [-2.2, 1.7], archer: [2, 2.5] },
} as const;

export const wardrobeStand = (name: keyof typeof STANDS) => {
  const { castle, troops, knight, paladin, archer } = STANDS[name];
  const isle = spotOf(HOME_ISLES[name].castle);
  return {
    castleStand: { at: beside(isle, [0, -2.1]), size: castle, orderWithoutRealm: SHOWN_CASTLE_ORDER },
    soldierStands: [
      { troop: Knight, at: beside(isle, knight), yaw: 0.12 },
      { troop: Paladin, at: beside(isle, paladin), yaw: 0.3 },
      { troop: Archer, at: beside(isle, archer), yaw: -0.3 },
    ],
    soldierSize: troops,
    frame: SKINS_FRAMES[name],
  } satisfies Omit<WardrobeStand, "castle" | "soldiers" | "heightAt">;
};
