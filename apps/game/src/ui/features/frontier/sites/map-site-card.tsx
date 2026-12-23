import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useWorldSpatialTiles } from "@/hooks/use-world-spatial-tiles";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { words } from "@/ui/design-system/kit/words";
import {
  ActionPaths,
  ActionType,
  armyOaths,
  configManager,
  journeyDistance,
  oathWellStamina,
} from "@bibliothecadao/eternum";
import { type NativeFactStore, safeInteger } from "@bibliothecadao/eternum/game-client";
import { gameSyncRegion, type TileSpatialRenderable } from "@bibliothecadao/eternum/game-sync";
import { useMemo } from "react";

import { useFrontierRealm } from "../frontier-home";
import { useOrderAt } from "../hud/army-order";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import { useFrameSheet } from "../use-frame-sheet";
import { useApproachTile } from "./approach";
import { type MapSiteKind, mapSite, mapSiteKind } from "./map-site-plan";
import { type MapSiteCardFacts, mapSiteCard, type SiteAction, type SiteTaker } from "./map-site-screen";
import { useSelectedOwnArmy } from "./selected-army";
import { inFlightWord } from "./site-card-screen";
import { sendSiteUse } from "./use-site";

const MAP_SITE_MODELS = ["ExplorerTroops", "TileOccupancy", "ArmyProgress"] as const;

export const useSelectedMapSite = (): { kind: MapSiteKind; tile: TileSpatialRenderable } | null => {
  const { isMapView } = useQuery();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const hexes = useMemo(() => (selectedHex ? [selectedHex] : []), [selectedHex]);
  const [tile] = useWorldSpatialTiles(hexes);
  const kind = mapSiteKind(tile?.occupierType);
  return isMapView && tile && kind ? { kind, tile } : null;
};

export const MapSiteCard = ({
  selected,
  onClose,
}: {
  selected: { kind: MapSiteKind; tile: TileSpatialRenderable };
  onClose: () => void;
}) => {
  const { setup, account } = useGame();
  const user = useSelectedOwnArmy();
  useNativeRevision(MAP_SITE_MODELS);
  const siteTile = selected.tile.hexCoords;
  const usable = useArmyOffersUse(siteTile) && user !== null;
  const approach = useOrderAt(useApproachTile(siteTile, user !== null && !usable));
  const userId = user ? safeInteger(user.army.explorer_id) : null;
  const armies = useDockArmies(useFrontierRealm());
  const army = armies.find((candidate) => candidate.explorerId === userId);
  const gain =
    selected.kind === "Well" && user && army?.stamina
      ? oathWellStamina(armyOaths(setup.store, user.army), army.stamina.max)
      : undefined;
  const inFlight = useInFlight("army", userId)?.order;
  const pickWaiting =
    userId !== null &&
    (setup.store.get("ArmyProgress", { game_id: configManager.getActiveGameId(), explorer_id: userId })?.oath_pick ??
      0) !== 0;

  const use = async () => {
    if (userId === null || !account.account) return;
    await sendSiteUse({
      systemCalls: setup.systemCalls,
      signer: account.account,
      explorerId: userId,
      site: { kind: selected.kind, tile: siteTile },
    });
  };
  const action: SiteAction | null = pickWaiting
    ? { kind: "refused", line: words.siteUse.oathPickFirst }
    : usable
      ? { kind: "use", busy: inFlightWord(inFlight, "use", words.using), onUse: use }
      : approach
        ? {
            kind: "move",
            prices: [
              { of: "stamina", amount: approach.stamina.cost },
              { of: "wheat", amount: approach.wheat.cost },
            ],
            onMove: () => requestOrderAt(approach.target),
          }
        : null;
  return (
    <MapSiteCardView
      kind={selected.kind}
      gain={gain}
      army={army}
      taker={selected.kind === "Shrine" ? siteTaker(setup.store, armies, userId, siteTile) : undefined}
      action={action}
      onClose={onClose}
    />
  );
};

export const MapSiteCardView = (card: MapSiteCardFacts) => {
  useFrameSheet({
    label: mapSite(card.kind).name,
    close: card.onClose,
    build: (space) => mapSiteCard(card, space),
  });
  return null;
};

const siteTaker = (
  store: NativeFactStore,
  armies: readonly DockArmy[],
  selectedId: number | null,
  site: { col: number; row: number },
): SiteTaker | undefined => {
  const gameId = configManager.getActiveGameId();
  const { spacing } = store.require("SettlementRules", { game_id: gameId });
  const region = gameSyncRegion({ alt: false, x: site.col, y: site.row }, Number(spacing));
  const placed = armies.flatMap((army) => {
    const at = store.entityOccupancy(gameId, army.explorerId);
    if (!at || gameSyncRegion({ alt: at.alt, x: at.col, y: at.row }, Number(spacing)) !== region) return [];
    return [{ army, tiles: journeyDistance({ x: at.col, y: at.row }, { x: site.col, y: site.row }) }];
  });
  const chosen = placed.find(({ army }) => army.explorerId === selectedId);
  const taker = chosen ?? [...placed].sort((a, b) => a.tiles - b.tiles)[0];
  if (!taker) return undefined;
  return { art: taker.army.art, label: taker.army.label, tiles: taker.tiles, nearest: chosen === undefined };
};

const useArmyOffersUse = (siteTile: { col: number; row: number }): boolean => {
  const path = useUIStore((state) => state.entityActions.actionPaths.get(ActionPaths.posKey(siteTile)));
  return path !== undefined && ActionPaths.getActionType(path) === ActionType.UseSite;
};
