import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import type { Price } from "@/ui/design-system/kit/price-faces";
import { words } from "@/ui/design-system/kit/words";

import type { ArmyOrder } from "../hud/army-order";
import { pricesOf } from "./site-card-screen";

export interface MoveAction {
  prices: readonly Price[];
  onMove: () => void;
}

export const moveActionOf = ({ stamina, wheat, target }: ArmyOrder): MoveAction => ({
  prices: [
    { of: "stamina", amount: stamina.cost },
    { of: "wheat", amount: wheat.cost },
  ],
  onMove: () => requestOrderAt(target),
});

export const moveButton = ({ prices, onMove }: MoveAction, look: HudLook): UiBox =>
  kitOf(look).button(words.move, onMove, {
    kind: "primary",
    iconUrl: iconUrl("move"),
    end: pricesOf(prices, look),
  });

export const moveOntoFoot = (move: MoveAction | null, look: HudLook): UiBox[] | undefined =>
  move && !look.phone ? [moveButton(move, look)] : undefined;
