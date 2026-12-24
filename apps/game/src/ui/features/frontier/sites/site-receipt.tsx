import { SupplyPostSheet } from "./supply-post-sheet";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";

import {
  configManager,
  siteDisplayName,
  isSupplyPost,
  readFrontierBeast,
  type FrontierBeast,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { guardedSiteKind, scaledToUnits } from "@bibliothecadao/types";

import { useFrameSheet } from "../use-frame-sheet";
import { useMoveOnto } from "./approach";
import type { MoveAction } from "./move-action";
import { receiptSheet, type ReceiptView } from "./site-receipt-screen";

const RECEIPT_MODELS = ["ExpeditionSite", "Guard"] as const;

type ClearedSite = { site: NativeRows["ExpeditionSite"]; beast?: FrontierBeast };

/** The site's receipt lives independently of whoever now occupies its tile. */
export function readClearedSite(
  store: NativeFactStore,
  gameId: number,
  hex: { col: number; row: number; alt: boolean },
): ClearedSite | null {
  const site = [...store.sitesAt(gameId, hex.col, hex.row, hex.alt)].find((site) => site.clear !== null);
  return site?.clear ? { site, beast: readFrontierBeast(store, gameId, Number(site.entity_id)) } : null;
}

export function useSelectedClearedSite(): ClearedSite | null {
  const { isMapView } = useQuery();
  const hex = useUIStore((state) => state.selectedHex);
  const alt = useUIStore((state) => state.mapLayer);
  const tile = isMapView ? hex : null;
  const select = useCallback(
    (store: NativeFactStore) =>
      tile ? readClearedSite(store, configManager.getActiveGameId(), { ...tile, alt }) : null,
    [tile, alt],
  );
  return useNativeSelection(RECEIPT_MODELS, select);
}

export const receiptOf = ({ site, beast }: ClearedSite): ReceiptView => {
  if (!site.clear) throw new Error("A site receipt requires a cleared site");
  const { reward } = site.clear;
  return {
    name: siteDisplayName(Number(site.entity_id)),
    cleared: guardedSiteKind(site.category, beast),
    reward: reward ? { resourceId: reward.resource_type, amount: scaledToUnits(BigInt(reward.amount)) } : undefined,
  };
};

export const ClearedSiteSheet = ({ selected, onClose }: { selected: ClearedSite; onClose: () => void }) => {
  const { setup } = useGame();
  const now = useCurrentDefaultTick();
  const receipt = receiptOf(selected);
  const move = useMoveOnto(selected.site);
  const isOutpost = selected.site.clear && isSupplyPost(setup.store, selected.site, selected.site.clear.home_id, now);
  return isOutpost ? (
    <SupplyPostSheet site={selected.site} receipt={receipt} move={move} onClose={onClose} />
  ) : (
    <ReceiptSheet receipt={receipt} move={move} onClose={onClose} />
  );
};

const ReceiptSheet = ({
  receipt,
  move,
  onClose,
}: {
  receipt: ReceiptView;
  move: MoveAction | null;
  onClose: () => void;
}) => {
  useFrameSheet({ label: receipt.name, close: onClose, build: (space) => receiptSheet(receipt, move, onClose, space) });
  return null;
};
