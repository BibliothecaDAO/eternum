import "@/ui/features/frontier/build/build-view.css";
import "./base-sheet.css";

import { AudioManager } from "@/audio/core/AudioManager";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useAllInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudCard, HudChip, HudSheet } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { ChosenFoot, Gives, RaisedPrice } from "@/ui/features/frontier/build/build-view";
import { realmPerHour } from "@/ui/features/frontier/hud/army-order";
import { storePriceKind } from "@/ui/features/frontier/stores";
import { buildRefusal } from "@/ui/features/settlement/construction/build-refusal";
import { BuildingThumbnail } from "@/ui/features/settlement/construction/building-thumbnail";
import { nearestOpenPlot, plotsHeld, useBuildingGhost, useOpenPlot } from "@/ui/features/settlement/construction/plots";
import { sendBuilding } from "@/ui/features/settlement/construction/send-building";
import { buildingOutput } from "@/ui/shared/lib/building-output";
import { knownAmount } from "@/ui/utils/utils";
import {
  buildingCostRise,
  configManager,
  getBalance,
  getBuildingCosts,
  getBuildingQuantity,
  getRealmInfo,
  resolveUseSimpleCost,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  BLITZ_BUILDING_TYPES,
  type BlitzBuilding,
  buildingName,
  formatAmount,
  formatRate,
  getProducedResource,
  rankName,
} from "@bibliothecadao/types";
import { useState } from "react";

const BASE_MODELS = [
  "Building",
  "PlayerStock",
  "ResourceBalance",
  "ResourceProduction",
  "ResourceWeight",
  "Structure",
  "StructureBuildings",
] as const;

type Realm = NativeRows["Structure"];

export const BaseSheet = ({ realm, onClose }: { realm: Realm; onClose: () => void }) => {
  const { store } = useNativeFacts(BASE_MODELS);
  const tick = useCurrentDefaultTick();
  const mode = useGameModeConfig();
  const names = usePlayerNames();
  const requestedSimpleCost = useUIStore((state) => state.useSimpleCost);
  const useSimpleCost = resolveUseSimpleCost(configManager.buildingCostMode, requestedSimpleCost);
  const [chosen, setChosen] = useState<BlitzBuilding | null>(null);
  const sending = useAllInFlight("plot").size > 0;
  const tapped = useOpenPlot(realm);
  const plot = tapped ?? nearestOpenPlot(store, realm);
  useBuildingGhost(sending ? undefined : (chosen ?? undefined), plot);

  const realmId = safeInteger(realm.entity_id);
  const plots = plotsHeld(store, realm);
  const cost = chosen === null ? [] : (getBuildingCosts(realmId, store, chosen, useSimpleCost) ?? []);
  const refusal =
    chosen === null
      ? undefined
      : buildRefusal({
          entityId: realmId,
          buildingType: chosen,
          useSimpleCost,
          store,
          realm: getRealmInfo(realmId, store, names.text),
          mode,
          targetSpot: plot,
          hasAvailableBuildingTile: plot !== undefined,
          cost,
          holdings: {
            held: (resource) => knownAmount(getBalance(realmId, resource, tick, store, realm.game_id).balance),
            perHour: (resource) => realmPerHour(store, realmId, resource, tick),
          },
        });

  const build = async (building: BlitzBuilding) => {
    if (!plot) return;
    AudioManager.getInstance().play("ui.build_place");
    try {
      await sendBuilding({ realmId, type: building, plot, useSimpleCost });
    } catch (error) {
      toast.failed(error, words.construction.buildFailed);
    }
  };

  return (
    <HudSheet
      label={rankName(realm.base.level)}
      icon="realm"
      cue={
        <HudChip icons={["hexagon"]} tip={words.plotsUsed(plots.used, plots.total)}>
          {`${plots.used} / ${plots.total}`}
        </HudChip>
      }
      onClose={onClose}
    >
      <div data-base-sheet className="build-sheet">
        <div className="base-grid">
          {BLITZ_BUILDING_TYPES.map((building) => (
            <BaseCard
              key={building}
              building={building}
              standing={readStanding(store, realm, building)}
              chosen={building === chosen}
              onChoose={() => setChosen(building)}
            />
          ))}
        </div>
        {chosen !== null && (
          <ChosenFoot
            name={buildingName(chosen, false)}
            refusal={refusal}
            sending={sending}
            onBuild={() => void build(chosen)}
          >
            <span className="build-chosen__line">
              <RaisedPrice
                prices={cost.map(({ resource, amount }) => ({ of: storePriceKind(resource), amount }))}
                raised={priceRise(store, realmId, chosen)}
              />
              <Gives gives={makes(chosen, buildingOutput(store, realm, chosen, null).total)} />
            </span>
          </ChosenFoot>
        )}
      </div>
    </HudSheet>
  );
};

type Standing = { copies: number; perSecond: number };

const readStanding = (store: NativeFactStore, realm: Realm, building: BlitzBuilding): Standing => {
  const realmId = safeInteger(realm.entity_id);
  return {
    copies: buildingCostRise(realmId, building, store).standing,
    perSecond: getBuildingQuantity(realmId, building, store) * buildingOutput(store, realm, building, null).total,
  };
};

const priceRise = (store: NativeFactStore, realmId: number, building: BlitzBuilding): string | undefined => {
  const { standing, times } = buildingCostRise(realmId, building, store);
  return times > 1 ? words.priceRaised(formatAmount(standing)) : undefined;
};

const makes = (building: BlitzBuilding, perSecond: number) => ({
  icon: resourceMeaning(getProducedResource(building)!),
  value: formatRate(perSecond),
});

const BaseCard = ({
  building,
  standing,
  chosen,
  onChoose,
}: {
  building: BlitzBuilding;
  standing: Standing;
  chosen: boolean;
  onChoose: () => void;
}) => (
  <HudCard
    size="sm"
    data-base-building={building}
    title={buildingName(building, false)}
    picture={<BuildingThumbnail building={building} />}
    corner={standing.copies > 0 && <span className="base-card-count">{words.shop.packCount(standing.copies)}</span>}
    detail={standing.perSecond > 0 ? <Gives gives={makes(building, standing.perSecond)} /> : undefined}
    selected={chosen}
    onClick={onChoose}
  />
);
