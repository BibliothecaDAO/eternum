import { sendOnce } from "@/hooks/store/use-actions-in-flight";
import { requireActiveGameClient } from "@/sync/active-game-client";
import type { BuildingType, HexPosition } from "@bibliothecadao/types";
import { useEffect, useRef } from "react";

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

/**
 * Whether a surface still shows the plot it sent a building to: until it shows another plot or closes. Its answer is a
 * surface's `SentFrom.isOpen`.
 */
export const useStillShowing = (plot: HexPosition): (() => boolean) => {
  const shown = useRef<HexPosition | null>(null);
  const { col, row } = plot;
  useEffect(() => {
    shown.current = { col, row };
    return () => {
      shown.current = null;
    };
  }, [col, row]);
  return () => shown.current?.col === col && shown.current?.row === row;
};

export const sendBuilding = ({
  realmId,
  type,
  plots,
  from,
}: {
  realmId: number;
  type: BuildingType;
  plots: HexPosition[];
  from?: SentFrom;
}): Promise<string | null> =>
  sendOnce(
    "plot",
    plotKey(realmId, ...plots),
    { type, plots: plots.map(({ col, row }) => ({ col, row })) },
    async () => {
      const sent = await requireActiveGameClient().actions.placeBuildings({
        structureId: realmId,
        buildingType: type,
        hexes: plots,
      });
      if (from?.isOpen()) from.close();
      return sent;
    },
  );

export const sendRaise = ({ realmId, to, plot }: { realmId: number; to: BuildingType; plot: HexPosition }) =>
  sendOnce("plot", plotKey(realmId, plot), { type: to, plots: [plot] }, () =>
    requireActiveGameClient().actions.raiseBuilding({ structureId: realmId, hex: plot }),
  );
