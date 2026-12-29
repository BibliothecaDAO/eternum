import type { HexPosition } from "@bibliothecadao/types";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { configManager } from "@bibliothecadao/eternum";
import { type DeepGeometryRules, deepCenter, deepGateRadius, deepMapSize } from "@bibliothecadao/eternum/game-client";

import type { FactView } from "@/sync/fact-views";
import { distanceInSteps, landNoise, pointOf, stepsFrom } from "./layer-lands";

const CINDER_STONE = "#504e4c";
export const DEEP_LAND_TONES = {
  coal: { body: "#404244", rim: "#38352f" },
  cinder: { body: CINDER_STONE, rim: "#484541" },
  fissures: { body: CINDER_STONE, rim: "#403b37" },
  basalt: { body: "#5b5f63", rim: "#535658" },
  ash: { body: "#8badbc", rim: "#adb9bc" },
  glass: { body: "#2d3031", rim: "#292b2c" },
} as const;

export type DeepLand = keyof typeof DEEP_LAND_TONES;

export interface DeepBoard {
  centre: HexPosition;
  ringSpacing: number;
  edge: number;
  troopsLostByRing: readonly number[];
}

export const deepBoardView: FactView<DeepBoard | null> = {
  models: ["DeepRules", "DeepRing", "DeepDay", "SettlementRules"],
  read: (store) => {
    const game_id = configManager.getActiveGameId();
    const rules = store.get("DeepRules", { game_id });
    const settlement = store.get("SettlementRules", { game_id });
    const size = deepMapSize(store, game_id);
    if (!rules || !settlement || size === undefined) return null;
    return deepBoard(
      deepCenter(settlement.spacing),
      rules,
      size,
      (ring) => store.require("DeepRing", { game_id, size, ring }).poison,
    );
  },
};

export function deepBoard(
  centre: HexPosition,
  rules: DeepGeometryRules,
  size: number,
  poisonAt: (ring: number) => bigint,
): DeepBoard {
  return {
    centre,
    ringSpacing: rules.ring_spacing,
    edge: deepGateRadius(rules, size),
    troopsLostByRing: Array.from({ length: size + 3 }, (_, ring) => Number(poisonAt(ring) / RESOURCE_PRECISION_BIGINT)),
  };
}

export function deepLandAt(hex: HexPosition, board: DeepBoard): DeepLand {
  const steps = stepsFrom(board.centre, hex);
  const distance = distanceInSteps(steps);
  if (distance > board.edge) return "coal";
  const half = Math.floor(board.ringSpacing / 2);
  const ring = Math.floor((distance + half) / board.ringSpacing);
  const isInnermostLine = ring > 0 && distance === ring * board.ringSpacing - half;
  if (ring === 1 && isInnermostLine) return "coal";
  const { x, y } = pointOf(steps);
  const isWorn = isInnermostLine && landNoise(x / 1.7, y / 1.7, 71) > 0.52;
  return landOfRing(isWorn ? ring - 1 : ring, board);
}

function landOfRing(ring: number, { troopsLostByRing }: DeepBoard): DeepLand {
  if (ring === 0) return "glass";
  const lost = troopsLostByRing[ring];
  if (lost === undefined) throw new Error(`No troop loss is known for ring ${ring}`);
  if (lost <= 100) return "ash";
  if (lost <= 200) return "basalt";
  return lost <= 300 ? "cinder" : "fissures";
}
