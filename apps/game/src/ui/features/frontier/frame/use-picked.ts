import { useUIStore } from "@/hooks/store/use-ui-store";
import { useIsOwnFightShown } from "@/hooks/use-as-before-the-blow";
import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import type { ID } from "@bibliothecadao/types";

import { useVictoryBurstPlaying } from "../sites/victory-burst";
import type { Picked } from "./hud-seats";

export const usePicked = (armiesWithAPanel: readonly { explorerId: ID }[]): Picked => {
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const isTileSelected = useUIStore((state) => state.selectedHex !== null);
  const isFoePicked = useFoeBlockStore(({ block }) => block !== null);
  const isVictoryPlaying = useVictoryBurstPlaying();
  const isFightShown = useIsOwnFightShown();
  if (isFoePicked || isFightShown || isVictoryPlaying) return "foe";
  if (armiesWithAPanel.some(({ explorerId }) => explorerId === selectedId)) return "army";
  return selectedId !== null || isTileSelected ? "place" : "nothing";
};
