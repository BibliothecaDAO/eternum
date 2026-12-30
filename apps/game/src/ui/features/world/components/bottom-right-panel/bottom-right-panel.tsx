import { words } from "@/ui/design-system/kit/words";

import { useFactView } from "@/hooks/use-fact-view";
import { playerStructuresView } from "@/sync/fact-views";
import { message, formatRate, resourceName, structureName } from "@bibliothecadao/types";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { isVillageLikeStructureCategory, normalizeStructureCategory } from "@/lib/structure-type-utils";
import { HudChip, HudMinimapFrame, HudPanel } from "@/ui/design-system/kit/hud-elements";
import { configManager, structureMapPosition } from "@bibliothecadao/eternum";
import { getActiveGameSyncRuntime } from "@bibliothecadao/eternum/game-sync";
import { useGame } from "@/hooks/context/game-context";
import { useQuery } from "@/hooks/helpers/use-query";
import { useNativeRow } from "@/hooks/helpers/use-native-facts";
import {
  BUILDINGS_CENTER,
  BuildingType,
  buildingName as nameOfBuilding,
  ResourcesIds,
  StructureType,
} from "@bibliothecadao/types";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { ResourceIcon } from "@/ui/design-system/molecules/resource-icon";
import { SelectedWorldmapEntity } from "@/ui/features/world/components/actions/selected-worldmap-entity";
import { RealmUpgradeCompact } from "@/ui/modules/entity-details/realm/realm-details";
import { requireActiveGameClient } from "@/sync/active-game-client";

import { buildingOutput } from "@/ui/shared/lib/building-output";
import { DestroyBuildingButton } from "./destroy-building-button";
import { HexMinimap } from "./hex-minimap";
import { followMinimapTiles, type MinimapTile } from "./minimap-plan";
import { presentedMineKind } from "@bibliothecadao/eternum";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import { toast } from "@/ui/features/event-feed/notify";

const LocalTilePanel = () => {
  const { setup } = useGame();
  const ordersAllowed = useUIStore(canIssueOrders);
  const selectedBuildingHex = useUIStore((state) => state.selectedBuildingHex);
  const setSelectedBuildingHex = useUIStore((state) => state.setSelectedBuildingHex);
  const structureEntityId = useUIStore((state) => state.structureEntityId);
  const playerStructures = useFactView(playerStructuresView);
  const mode = useGameModeConfig();

  const liveStructure = useNativeRow("Structure", {
    game_id: configManager.getActiveGameId(),
    entity_id: structureEntityId,
  });
  const selectedStructure = useMemo(() => {
    const base = liveStructure?.base;
    if (!base) return null;
    return {
      structureId: safeInteger(liveStructure.entity_id),
      category: normalizeStructureCategory(base.category),
    };
  }, [liveStructure]);

  useEffect(() => {
    if (!selectedStructure) return;
    if (!selectedBuildingHex || selectedBuildingHex.structureId !== selectedStructure.structureId) {
      setSelectedBuildingHex({
        structureId: selectedStructure.structureId,
        innerCol: BUILDINGS_CENTER[0],
        innerRow: BUILDINGS_CENTER[1],
      });
    }
  }, [selectedBuildingHex, selectedStructure, setSelectedBuildingHex]);

  const building = useNativeRow(
    "Building",
    selectedBuildingHex && selectedStructure && selectedBuildingHex.structureId === selectedStructure.structureId
      ? {
          game_id: configManager.getActiveGameId(),
          structure_id: selectedStructure.structureId,
          inner_col: selectedBuildingHex.innerCol,
          inner_row: selectedBuildingHex.innerRow,
        }
      : undefined,
  );

  const buildingCategory = useMemo(() => {
    if (!building) return null;
    return typeof building.category === "bigint" ? Number(building.category) : building.category;
  }, [building]);

  const isCastleTile =
    !!selectedBuildingHex &&
    selectedBuildingHex.innerCol === BUILDINGS_CENTER[0] &&
    selectedBuildingHex.innerRow === BUILDINGS_CENTER[1];

  const selectedStructureCategory = selectedStructure?.category ?? null;
  const hasBuilding = buildingCategory !== null && buildingCategory !== BuildingType.None;
  const buildingName = (() => {
    if (isCastleTile) {
      if (selectedStructureCategory === StructureType.Realm) return "Castle";
      if (isVillageLikeStructureCategory(selectedStructureCategory)) return mode.labels.village;
      if (selectedStructureCategory === StructureType.Mine)
        return structureName(StructureType.Mine, presentedMineKind(liveStructure!));
      if (selectedStructureCategory === StructureType.Hyperstructure) return "Hyperstructure";
      if (selectedStructureCategory === StructureType.Bank) return "Bank";
      return "Structure";
    }
    if (hasBuilding) {
      return nameOfBuilding(buildingCategory, mode.id === "frontier");
    }
    if (building) return message("notice.emptyTile");
    return message("notice.localTile");
  })();

  const producedResource = useMemo<ResourcesIds | undefined>(() => {
    if (!hasBuilding || buildingCategory === null) return undefined;
    return configManager.getResourceBuildingProduced(buildingCategory as BuildingType);
  }, [buildingCategory, hasBuilding]);

  // What this building makes on this structure, a realm's rate or a village's (the one output source).
  const producedPerSecond = useMemo(() => {
    if (producedResource === undefined || !liveStructure) return 0;
    return buildingOutput(setup.store, liveStructure, buildingCategory as BuildingType, null).total;
  }, [producedResource, liveStructure, buildingCategory, setup.store]);

  const [isActionLoading, setIsActionLoading] = useState(false);

  const canManageBuilding =
    ordersAllowed && playerStructures.some((structure) => structure.entityId === structureEntityId);

  const panelTitle = selectedBuildingHex
    ? `${buildingName} · (${selectedBuildingHex.innerCol}, ${selectedBuildingHex.innerRow})`
    : words.buildingPanel.noTileSelected;

  const handleDestroy = async () => {
    if (!selectedBuildingHex || !canManageBuilding || isActionLoading) return;
    if (isCastleTile) return;
    setIsActionLoading(true);
    try {
      await requireActiveGameClient().actions.destroyBuilding({
        structureId: structureEntityId,
        hex: { col: selectedBuildingHex.innerCol, row: selectedBuildingHex.innerRow },
      });
    } catch (error) {
      toast.failed(error, words.buildingPanel.destroyFailed);
    } finally {
      setIsActionLoading(false);
    }
  };

  // ---- Local-tile render ---------------------------------------------------
  if (!selectedBuildingHex) {
    return (
      <HudPanel collapsible={false} bodyClassName="text-center">
        <p className="text-hud-body text-hud-ink">{words.buildingPanel.noBuildingSelected}</p>
      </HudPanel>
    );
  }

  // Castle tile — the realm rail already prints level / population / guards
  // so we don't repeat them here. Just the header strip (coords + Re-sync)
  // and the upgrade card, which carries its own production + missing-
  // resource breakdown.
  if (isCastleTile) {
    return (
      <HudPanel title={panelTitle}>
        <RealmUpgradeCompact />
      </HudPanel>
    );
  }

  if (!hasBuilding) {
    return (
      <HudPanel title={panelTitle}>
        <p className="text-hud-body text-hud-muted">{words.buildingPanel.openPlot}</p>
      </HudPanel>
    );
  }

  return (
    <HudPanel
      title={panelTitle}
      icon="production"
      cue={
        canManageBuilding ? (
          <span onClick={(event) => event.stopPropagation()}>
            <DestroyBuildingButton
              key={`${selectedBuildingHex.structureId}:${selectedBuildingHex.innerCol}:${selectedBuildingHex.innerRow}`}
              busy={isActionLoading}
              onDestroy={handleDestroy}
            />
          </span>
        ) : undefined
      }
    >
      {producedResource !== undefined && (
        <div className="flex items-center gap-2">
          <span className="text-hud-label text-hud-muted">{words.buildingPanel.produces}</span>
          <HudChip tone="good" tip={resourceName(producedResource, false)}>
            {formatRate(producedPerSecond)}
            <ResourceIcon withTooltip={false} resource={producedResource} size="xs" />
          </HudChip>
        </div>
      )}
    </HudPanel>
  );
};

/**
 * What a minimap draws: the active map layer's tiles with their occupants, the hex to keep in view and the hex to
 * mark. In the realm view both stay on the active realm, so the player keeps a stable reference while zoomed into one
 * keep; on the world map they follow the camera and the selection.
 */
export const useMinimapTiles = () => {
  const [tiles, setTiles] = useState<MinimapTile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const mapLayer = useUIStore((state) => state.mapLayer);

  useEffect(() => {
    const projection = getActiveGameSyncRuntime()?.getWorldSpatialProjection();
    if (!projection) {
      console.error("[MinimapPanel] WorldSpatialProjection is unavailable for the active game");
      setIsLoading(false);
      return;
    }

    return followMinimapTiles(projection, mapLayer, (next) => {
      setTiles(next);
      setIsLoading(false);
    });
  }, [mapLayer]);

  return { tiles, isLoading };
};

export const useMinimapReading = () => {
  const {
    setup: { store },
  } = useGame();
  const { tiles, isLoading } = useMinimapTiles();
  const { isMapView } = useQuery();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const cameraTargetHex = useUIStore((state) => state.cameraTargetHex);
  const structureEntityId = useUIStore((state) => state.structureEntityId);
  const playerStructures = useFactView(playerStructuresView);

  const activeRealmHex = useMemo(() => {
    if (isMapView) return null;
    const active = playerStructures.find((entry) => entry.entityId === structureEntityId);
    if (!active?.structure) return null;
    const position = structureMapPosition(store, active.structure);
    if (!position) return;
    return { col: position.x, row: position.y };
  }, [isMapView, playerStructures, store, structureEntityId]);

  return {
    tiles,
    isLoading,
    cameraTargetHex: activeRealmHex ?? cameraTargetHex,
    selectedHex: activeRealmHex ?? selectedHex,
  };
};

export const MinimapPanel = () => {
  const { tiles, isLoading, cameraTargetHex, selectedHex } = useMinimapReading();
  return (
    <HudMinimapFrame loading={isLoading} className="h-hud-phone-minimap">
      <HexMinimap tiles={tiles} selectedHex={selectedHex} cameraTargetHex={cameraTargetHex} />
    </HudMinimapFrame>
  );
};

/** Local building selection never takes precedence over the world view. */
export const useSelectedTileDetails = (): ReactNode => {
  const { isMapView } = useQuery();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const selectedBuildingHex = useUIStore((state) => state.selectedBuildingHex);
  if (!isMapView && selectedBuildingHex) return <LocalTilePanel />;
  if (selectedHex) return <SelectedWorldmapEntity />;
  return null;
};
