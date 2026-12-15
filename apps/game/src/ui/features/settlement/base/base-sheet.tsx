import "@/ui/features/frontier/build/build-view.css";
import "./base-sheet.css";

import { AudioManager } from "@/audio/core/AudioManager";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useAllInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { Icon } from "@/ui/design-system/icon";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { HudButton, HudCard, HudChip, HudPrice, HudSheet, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { ChosenFoot, Gives, RaisedPrice } from "@/ui/features/frontier/build/build-view";
import { realmPerHour } from "@/ui/features/frontier/hud/army-order";
import { RefusedVerb } from "@/ui/features/frontier/refused-verb";
import { useTappedBuilding } from "@/ui/features/frontier/research/selected-building";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";
import { castleUpgradeRefusal } from "@/ui/features/frontier/upgrade/castle-upgrade";
import { buildRefusal } from "@/ui/features/settlement/construction/build-refusal";
import { BuildingThumbnail } from "@/ui/features/settlement/construction/building-thumbnail";
import {
  isOpenPlot,
  nearestOpenPlot,
  plotsHeld,
  useBuildingGhost,
  useOpenPlot,
} from "@/ui/features/settlement/construction/plots";
import { sendBuilding } from "@/ui/features/settlement/construction/send-building";
import { type RealmLevelUp, useRealmLevelUp } from "@/ui/modules/entity-details/hooks/use-realm-level-up";
import { buildingOutput } from "@/ui/shared/lib/building-output";
import { knownAmount } from "@/ui/utils/utils";
import {
  buildablePlotCount,
  buildingCostRise,
  buildingLine,
  getBalance,
  getBuildingCosts,
  getRealmInfo,
  raisedLineOf,
} from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  BLITZ_BUILDING_TYPES,
  type BlitzBuilding,
  blitzBuildingsName,
  type BuildingType,
  formatAmount,
  formatRate,
  getProducedResource,
  type HexPosition,
  rankName,
} from "@bibliothecadao/types";
import { useEffect, useState } from "react";

import { castleOpens, closedLevelRefusal, type LineLevel, lineName, readLine, readRaise } from "./building-lines";
import { LineRows, Makes } from "./line-rows";
import { TroopOrder } from "./troop-order";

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
  const [picked, setPicked] = useState<BlitzBuilding | "castle" | null>(null);
  const [ordering, setOrdering] = useState<BuildingType | null>(null);
  const setSelectedBuildingHex = useUIStore((state) => state.setSelectedBuildingHex);
  const dragged = useUIStore((state) => state.draggedPlots);
  const setDragged = useUIStore((state) => state.setDraggedPlots);
  const tappedBuilding = useTappedBuilding(realm);
  const tappedLine = tappedBuilding ? raisedLineOf(tappedBuilding.category) : undefined;
  const chosen = tappedLine ?? (picked === "castle" ? null : picked);
  const openLine = chosen !== null && raisedLineOf(chosen) ? chosen : null;
  const sending = useAllInFlight("plot").size > 0;
  const tapped = useOpenPlot(realm);
  const plot = tapped ?? nearestOpenPlot(store, realm);

  const realmId = safeInteger(realm.entity_id);
  const levelUp = useRealmLevelUp(realmId);
  const plotsUsed = plotsHeld(store, realm);
  const held = (resource: number) => knownAmount(getBalance(realmId, resource, tick, store, realm.game_id).balance);
  const chosenPlots =
    chosen === null
      ? []
      : plotsToBuild(
          dragged.filter((each) => isOpenPlot(store, realm, each)),
          plot,
          (copies) => paysFor(getBuildingCosts(realmId, store, chosen, copies) ?? [], held),
        );
  const copies = Math.max(1, chosenPlots.length);
  const cost = chosen === null ? [] : (getBuildingCosts(realmId, store, chosen, copies) ?? []);
  useEffect(() => {
    return () => setDragged([]);
  }, [chosen, setDragged]);
  useEffect(() => {
    if (dragged.length > 0 && dragged.length !== chosenPlots.length) setDragged(chosenPlots);
  });
  const refusal =
    chosen === null
      ? undefined
      : (closedLevelRefusal(realm, chosen) ??
        buildRefusal({
          entityId: realmId,
          buildingType: chosen,
          store,
          realm: getRealmInfo(realmId, store, names.text),
          mode,
          targetSpot: chosenPlots[0],
          hasAvailableBuildingTile: chosenPlots.length > 0,
          cost,
          holdings: {
            held,
            perHour: (resource) => realmPerHour(store, realmId, resource, tick),
          },
        }));
  useBuildingGhost(sending || refusal ? undefined : (chosen ?? undefined), chosenPlots);

  const build = async (building: BlitzBuilding) => {
    if (chosenPlots.length === 0) return;
    AudioManager.getInstance().play("ui.build_place");
    setDragged([]);
    try {
      await sendBuilding({ realmId, type: building, plots: chosenPlots });
    } catch (error) {
      toast.failed(error, words.construction.buildFailed);
    }
  };

  const buildFoot = chosen !== null && (
    <ChosenFoot
      name={blitzBuildingsName(chosen, copies)}
      count={chosenPlots.length}
      refusal={refusal}
      sending={sending}
      onBuild={() => void build(chosen)}
    >
      <span className="build-chosen__line">
        <RaisedPrice
          prices={cost.map(({ resource, amount }) => ({ of: resourcePriceKind(resource), amount }))}
          raised={priceRise(store, realmId, chosen)}
        />
        <Gives gives={makes(chosen, buildingOutput(store, realm, chosen, null).total * copies)} />
      </span>
    </ChosenFoot>
  );

  if (openLine !== null && ordering !== null && buildingLine(openLine).includes(ordering))
    return (
      <TroopOrder
        key="order"
        store={store}
        realm={realm}
        building={ordering}
        tick={tick}
        onClose={() => setOrdering(null)}
      />
    );

  if (openLine !== null)
    return (
      <HudSheet
        key="line"
        label={lineName(openLine)}
        icon={resourceMeaning(getProducedResource(openLine)!)}
        onClose={() => {
          if (tappedLine) setSelectedBuildingHex(null);
          setPicked(null);
        }}
      >
        <div data-base-sheet className="build-sheet">
          <LineRows
            store={store}
            realm={realm}
            line={readLine(store, realm, openLine, tick)}
            tapped={tappedBuilding}
            tick={tick}
            onMake={setOrdering}
          />
          {buildFoot}
        </div>
      </HudSheet>
    );

  return (
    <HudSheet
      key="base"
      label={rankName(realm.base.level)}
      icon="realm"
      cue={
        <span className="flex items-center gap-1.5">
          {levelUp?.mode === "level-up" && (
            <HudButton
              kind="secondary"
              size="sm"
              icon="upgrade"
              aria-label={levelUp.word}
              aria-pressed={picked === "castle"}
              onClick={() => setPicked("castle")}
            >
              {levelUp.nextLevelName}
            </HudButton>
          )}
          <HudChip icons={["hexagon"]} tip={words.plotsUsed(plotsUsed.used, plotsUsed.total)}>
            {`${plotsUsed.used} / ${plotsUsed.total}`}
          </HudChip>
        </span>
      }
      onClose={onClose}
    >
      <div data-base-sheet className="build-sheet">
        <div className="base-grid">
          {BLITZ_BUILDING_TYPES.map((building) => {
            const line = readLine(store, realm, building, tick);
            return (
              <BaseCard
                key={building}
                building={building}
                copies={buildingCostRise(realmId, building, store).standing}
                line={line}
                raisable={line.some((level) => canRaise(store, realm, level, tick))}
                chosen={building === chosen}
                onChoose={() => setPicked(building)}
              />
            );
          })}
        </div>
        {picked === "castle" && levelUp?.mode === "level-up" ? (
          <CastleFoot levelUp={levelUp} refusal={castleUpgradeRefusal(store, realm, levelUp, tick)} />
        ) : (
          buildFoot
        )}
      </div>
    </HudSheet>
  );
};

const CastleFoot = ({ levelUp, refusal }: { levelUp: RealmLevelUp; refusal: Refusal | undefined }) => {
  const note = (
    <span data-build-chosen className="build-chosen">
      <b className="build-chosen__name">{levelUp.nextLevelName}</b>
      <span className="build-chosen__line">
        <HudPrice
          prices={levelUp.requirements.map(({ resource, amount }) => ({ of: resourcePriceKind(resource), amount }))}
        />
        <Gives gives={{ icon: "hexagon", value: formatAmount(buildablePlotCount(levelUp.nextLevel)) }} />
        {castleOpens(levelUp.nextLevel)}
      </span>
    </span>
  );
  if (refusal) return <RefusedVerb word={words.upgrade} icon="upgrade" refusal={refusal} note={note} />;
  return (
    <HudWindowFoot note={note}>
      <HudButton
        kind="primary"
        icon="upgrade"
        busy={levelUp.loading ? words.upgrading : undefined}
        onClick={levelUp.run}
      >
        {words.upgrade}
      </HudButton>
    </HudWindowFoot>
  );
};

const canRaise = (store: NativeFactStore, realm: Realm, level: LineLevel, tick: number): boolean => {
  const raise = readRaise(store, realm, level, tick);
  return raise !== undefined && raise.short === undefined;
};

const plotsToBuild = (
  dragged: HexPosition[],
  nearest: HexPosition | undefined,
  pays: (copies: number) => boolean,
): HexPosition[] => {
  if (dragged.length === 0) return nearest ? [nearest] : [];
  let copies = 1;
  while (copies < dragged.length && pays(copies + 1)) copies += 1;
  return dragged.slice(0, copies);
};

const paysFor = (cost: { resource: number; amount: number }[], held: (resource: number) => number | undefined) =>
  cost.every(({ resource, amount }) => (held(resource) ?? 0) >= amount);

const priceRise = (store: NativeFactStore, realmId: number, building: BlitzBuilding): string | undefined => {
  const { standing, times } = buildingCostRise(realmId, building, store);
  return times > 1 ? words.priceRaised(formatAmount(standing)) : undefined;
};

const makes = (building: BuildingType, perSecond: number) => ({
  icon: resourceMeaning(getProducedResource(building)!),
  value: formatRate(perSecond),
});

const BaseCard = ({
  building,
  copies,
  line,
  raisable,
  chosen,
  onChoose,
}: {
  building: BlitzBuilding;
  copies: number;
  line: LineLevel[];
  raisable: boolean;
  chosen: boolean;
  onChoose: () => void;
}) => {
  const making = line.filter(({ perSecond }) => perSecond > 0);
  const highest = line.findLast(({ copies }) => copies > 0)?.building ?? building;
  return (
    <HudCard
      size="sm"
      data-base-building={building}
      data-can-raise={raisable || undefined}
      title={lineName(building)}
      picture={<BuildingThumbnail building={highest} />}
      actions={
        raisable && (
          <span
            role="img"
            aria-label={words.buildingLine.canRaise}
            data-tip={words.buildingLine.canRaise}
            className="base-card-raise"
          >
            <Icon name="upgrade" size={16} />
          </span>
        )
      }
      corner={copies > 0 && <span className="base-card-count">{words.shop.packCount(copies)}</span>}
      detail={
        making.length > 0 ? (
          <span className="line-detail">
            {making.map((level) => (
              <Gives key={level.building} gives={makes(level.building, level.perSecond)} />
            ))}
          </span>
        ) : (
          <Makes building={highest} />
        )
      }
      selected={chosen}
      onClick={onChoose}
    />
  );
};
