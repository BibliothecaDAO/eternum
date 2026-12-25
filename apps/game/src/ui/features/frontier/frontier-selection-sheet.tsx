import { DeepSiteCard, useSelectedDeepSite } from "./deep/deep-site-card";
import { ClearedSiteSheet, receiptOf, useSelectedClearedSite } from "./sites/site-receipt";
import { receiptSection } from "./sites/site-receipt-screen";
import type { HudLook } from "@/three/ui/hud-look";
import { isEnteredOnTheMap, RealmSpireSheet, useSelectedSpire, useSpireAtArmy } from "./spire-card";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import { useEffect, type ReactNode } from "react";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { useOpenPlot } from "@/ui/features/settlement/construction/plots";
import { BuildSheet } from "./build/build-sheet";
import { MapSiteCard, useSelectedMapSite } from "./sites/map-site-card";
import { TileCard, useSelectedTarget } from "./sites/tile-card";
import { SpireCard, useSelectedTileObject } from "./sites/tile-object-cards";
import { CastleUpgrade, useKeepSelected } from "./upgrade/castle-upgrade";
import { TransferTroopsSheet, useSelectedTransfer } from "./army/transfer-troops";
import { ReinforceSheet, useSelectedReinforcement } from "./army/reinforce";
import { InspectedArmyCard } from "./army/frontier-army";
import { useSelectedOtherArmy } from "./hud/dock-armies";
import { BuildingCard } from "./building/building-card";
import { useTappedBuilding } from "./research/selected-building";

export type SelectionCardKind =
  | "transfer"
  | "reinforce"
  | "plot"
  | "deep-site"
  | "other-army"
  | "target"
  | "cleared"
  | "site"
  | "realm-spire"
  | "spire"
  | "keep"
  | "building";

export const useSelectionCard = ({
  realm,
  onResearch,
}: {
  /** The realm the board draws: the player's own, or the realm they visit or watch. */
  realm: NativeRows["Structure"] | null;
  /** Opens Research, on a node where the card names one, for a card whose next step is there. */
  onResearch: (node?: string) => void;
}): { key: string; sheet: ReactNode } | null => {
  const selectedHex = useUIStore((state) => state.selectedHex);
  const selectedBuildingHex = useUIStore((state) => state.selectedBuildingHex);
  const openPlot = useOpenPlot(realm);
  const otherArmy = useSelectedOtherArmy();
  const target = useSelectedTarget();
  const cleared = useSelectedClearedSite();
  const mapSite = useSelectedMapSite();
  const deepSite = useSelectedDeepSite();
  const tileObject = useSelectedTileObject();
  const keep = useKeepSelected(realm);
  const building = useTappedBuilding(realm);
  const spire = useSelectedSpire();
  const spireAtArmy = useSpireAtArmy(useUIStore((state) => state.entityActions.selectedEntityId) ?? null);
  const entersOnTheMap =
    spire !== null && spireAtArmy?.col === spire.col && spireAtArmy.row === spire.row && isEnteredOnTheMap(spireAtArmy);
  const transfer = useSelectedTransfer(realm);
  const reinforcing = useSelectedReinforcement(realm);
  const closeSelectedTile = useUIStore((state) => state.closeSelectedTile);
  const setSelectedBuildingHex = useUIStore((state) => state.setSelectedBuildingHex);
  const armyWhereItStands = useUIStore(
    (state) => state.mapSelection?.kind === "army" && state.mapSelection.tile === "own",
  );
  const close = () => {
    closeSelectedTile();
    setSelectedBuildingHex(null);
  };
  const foughtId = useFoeBlockStore((state) => state.foughtId);
  const wonOnTheMap = cleared !== null && foughtId === Number(cleared.site.entity_id);
  useEffect(() => {
    if (!wonOnTheMap) return;
    closeSelectedTile();
  }, [wonOnTheMap, closeSelectedTile]);
  useEffect(() => {
    return () => useFoeBlockStore.getState().fight(null);
  }, [selectedHex?.col, selectedHex?.row]);
  const receipt = cleared ? (look: HudLook) => receiptSection(receiptOf(cleared), look) : undefined;
  const at = `${selectedHex?.col},${selectedHex?.row}:${selectedBuildingHex?.innerCol},${selectedBuildingHex?.innerRow}`;
  const card = (kind: SelectionCardKind, sheet: ReactNode) => ({ key: `${kind}@${at}`, sheet });
  if (realm && transfer) return card("transfer", <TransferTroopsSheet realm={realm} pair={transfer} onClose={close} />);
  if (realm && reinforcing)
    return card(
      "reinforce",
      <ReinforceSheet realm={realm} army={reinforcing.army} post={reinforcing.post} onClose={close} />,
    );
  if (realm && openPlot) return card("plot", <BuildSheet realm={realm} plot={openPlot} onClose={close} />);
  if (deepSite) return card("deep-site", <DeepSiteCard site={deepSite} onClose={close} />);
  if (otherArmy)
    return card("other-army", <InspectedArmyCard inspected={otherArmy} receipt={receipt} onClose={close} />);
  if (target) return card("target", <TileCard selected={target} onClose={close} receipt={receipt} />);
  if (wonOnTheMap) return null;
  if (cleared && !armyWhereItStands) return card("cleared", <ClearedSiteSheet selected={cleared} onClose={close} />);
  if (mapSite) return card("site", <MapSiteCard selected={mapSite} onClose={close} />);
  if (spire && !armyWhereItStands && !entersOnTheMap)
    return card("realm-spire", <RealmSpireSheet spire={spire} onClose={close} />);
  if (entersOnTheMap) return null;
  if (tileObject?.kind === "spire") return card("spire", <SpireCard onClose={close} />);
  if (realm && keep) return card("keep", <CastleUpgrade realm={realm} onResearchPage={onResearch} onClose={close} />);
  if (realm && building)
    return card(
      "building",
      <BuildingCard realm={realm} building={building} onResearchPage={onResearch} onClose={close} />,
    );
  return null;
};
