import { sendOnce } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { requireActiveGameClient } from "@/sync/active-game-client";
import type { BuildingType, HexPosition } from "@bibliothecadao/types";

export const plotKey = (realmId: number, ...plots: HexPosition[]): string =>
  `${realmId}:${plots.map(({ col, row }) => `${col},${row}`).join(";")}`;

/**
 * The surface a building was sent from, closed once the transaction is sent while it is still the one open: an answer
 * that arrives after the player opened another plot never closes that one.
 */
interface SentFrom {
  isOpen: () => boolean;
  close: () => void;
}

export const isPlotSelected = (realmId: number, { col, row }: HexPosition): boolean => {
  const selected = useUIStore.getState().selectedBuildingHex;
  return selected?.structureId === realmId && selected.innerCol === col && selected.innerRow === row;
};

export const sendBuilding = ({
  realmId,
  type,
  plots,
  facing,
  from,
}: {
  realmId: number;
  type: BuildingType;
  plots: HexPosition[];
  facing: number;
  from?: SentFrom;
}): Promise<string | null> =>
  sendOnce(
    "plot",
    plotKey(realmId, ...plots),
    { type, plots: plots.map(({ col, row }) => ({ col, row })), facing },
    async () => {
      const sent = await requireActiveGameClient().actions.placeBuildings({
        structureId: realmId,
        buildingType: type,
        hexes: plots,
        facing,
      });
      if (from?.isOpen()) from.close();
      return sent;
    },
  );

export const sendRaise = ({ realmId, to, plot }: { realmId: number; to: BuildingType; plot: HexPosition }) =>
  sendOnce("plot", plotKey(realmId, plot), { type: to, plots: [plot], facing: 0 }, () =>
    requireActiveGameClient().actions.raiseBuilding({ structureId: realmId, hex: plot }),
  );
