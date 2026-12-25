import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useGame } from "@/hooks/context/game-context";
import { FRONTIER_TROOP_TIER } from "./frontier-troops";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useQuery } from "@/hooks/helpers/use-query";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { showDeployOnMap } from "@/three/scenes/worldmap-deploy-request";
import { toast } from "@/ui/features/event-feed/notify";
import { openArmyDeployment } from "@/ui/features/military/utils/open-army-deployment";
import { useDeployRing } from "@/ui/features/military/components/unified-army-creation-modal/use-deploy-ring";
import { type ExpeditionRules } from "@bibliothecadao/eternum";
import { type NativeFactStore, safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  sharedWords,
  type TroopTier,
  type TroopType,
  type Direction,
  getTroopResourceId,
  ResourcesIds,
} from "@bibliothecadao/types";
import { useCallback, useEffect, useRef, useState } from "react";

import { useGoToFrontierPlace } from "../frontier-home";
import { useRealmStores } from "../realm-stores";
import { FRONTIER_TROOPS, madeStoreOf } from "../stores";
import { realmWait } from "@/ui/design-system/kit/reasons";
import { realmStock } from "../hud/army-order";
import { readTroopMeaning, TROOP_MEANING_MODELS } from "@/ui/design-system/domain-icon-meaning";
import {
  bestOpenSlot,
  deployArmy,
  deployDirection,
  deployRange,
  marchOn,
  previewDeploy,
  wheatStopsAt,
} from "./deploy-plan";
import type { DeployTroopChoice } from "./deploy-screen";
import { DeployView } from "./deploy-view";
import { troopFigures } from "./troop-figures";
import { useTroopCount } from "./troop-count";
import { useDeployPlan } from "./use-deploy-plan";
import { playOnApplied } from "@/audio/sound-cues";
import { words } from "@/ui/design-system/kit/words";

/**
 * Deploy over the game's facts: the realm's plan, the count the player sets, the tile, and the Deploy command. The
 * tile is the deploy order's (openArmyDeployment): the one beside the realm the player held or tapped on the map, else
 * the first open one. While the sheet is open the map shows that order (showDeployOnMap), where a tap on another lit
 * tile orders again; opened anywhere else (the Realm board's dock), the sheet brings the map up.
 */
export const DeploySheet = ({
  realm,
  rules,
  onClose,
}: {
  realm: NativeRows["Structure"];
  rules: ExpeditionRules;
  onClose: () => void;
}) => {
  const { setup } = useGame();
  const defaultTick = useCurrentDefaultTick();
  const [troopType, setTroopType] = useState<TroopType>();
  const plan = useDeployPlan(realm, troopType);
  const { center, ring } = useDeployRing(realm);
  const ordered = useUIStore((state) => state.pendingMilitaryAction?.direction ?? null);
  const direction = deployDirection(ring, ordered);
  const pickedSlot = useUIStore((state) => state.pendingMilitaryAction?.slot);
  const start =
    pickedSlot === undefined ? bestOpenSlot(plan?.open ?? []) : plan?.open.find((slot) => slot.slot === pickedSlot);
  const march = start?.start && marchOn(start.start, 0);
  const range = plan ? deployRange(plan, march) : { troopsMax: 0, wheatMax: 0, max: 0 };
  const { count: shown, choose, backToMax } = useTroopCount(range);
  const preview = plan ? previewDeploy(plan, march, shown) : null;
  const wheatStop = wheatStopsAt(range, shown);
  const pickSlot = (slot: number) =>
    openArmyDeployment({
      structureId: safeInteger(realm.entity_id),
      isExplorer: true,
      slot,
      direction: direction ?? undefined,
    });
  const realmId = safeInteger(realm.entity_id);
  const goToPlace = useGoToFrontierPlace(realm);
  useMapUnderDeploy(goToPlace);
  useDeployOnMap(realmId, direction);
  const deploying = useInFlight("deploy", realmId) !== undefined;
  const wheat = realmStock(setup.store, realmId, ResourcesIds.Wheat, defaultTick);
  const stores = useRealmStores(realm, rules);
  const troopWaits = FRONTIER_TROOPS.flatMap((type) => {
    const kind = madeStoreOf(getTroopResourceId(type, FRONTIER_TROOP_TIER));
    const wait = kind ? stores?.[kind].nextIn : undefined;
    return wait === undefined ? [] : [wait];
  });
  const nextTroopIn = troopWaits.length ? Math.min(...troopWaits) : undefined;

  /** The sheet closes as the army leaves; its slot on the dock carries the wait, and a refusal says why there. */
  const deploy = async () => {
    const troops = plan?.troops;
    if (!troops || direction === null || !preview || !start) return;
    try {
      await sendOnce("deploy", realmId, start.slot, async () => {
        const sent = await deployArmy(
          requireActiveGameClient().actions,
          realm,
          troops,
          preview.count,
          direction,
          start.slot,
        );
        onClose();
        return sent;
      }).then(playOnApplied("unit.march"));
    } catch (error) {
      toast.failed(error, words.deploy.deployFailed);
    }
  };

  const arts = useTroopArts(realm, plan?.choices ?? []);
  const troopChoices: DeployTroopChoice[] =
    plan?.choices.map((troops, index) => {
      return {
        category: troops.type,
        name: sharedWords.frontierTroopNames[troops.type].other,
        art: arts[index]!,
        atHome: troops.atHome,
      };
    }) ?? [];

  return (
    <DeployView
      troopSelection={{
        choices: troopChoices,
        selected: plan?.troops?.type,
        onPick: (type) => {
          setTroopType(type);
          backToMax();
        },
        figures: troopFigures(setup.store, realm.game_id),
      }}
      art={troopChoices.find(({ category }) => category === plan?.troops?.type)?.art}
      troopsAtHome={plan ? (plan.troops?.atHome ?? 0) : undefined}
      count={preview?.count}
      amount={{ most: range.wheatMax, max: range.max }}
      onCount={choose}
      start={start}
      slots={{ open: plan?.open, onPick: pickSlot }}
      atCap={plan?.atCap ?? false}
      troopsWait={nextTroopIn}
      wheatCost={preview?.wheatCost}
      wheat={preview?.wheat}
      tile={start && center ? (direction === null ? "none" : "open") : undefined}
      canDeploy={Boolean(plan?.troops && preview && direction !== null && start)}
      sending={deploying}
      onDeploy={() => void deploy()}
      wheatLimit={
        plan?.raise && march && wheatStop
          ? {
              ...wheatStop,
              held: plan.raise.wheat,
              perTroop: plan.raise.wheatToGo(1, march),
              wait: realmWait(wheat, plan.raise.wheatToGo(1, march)),
            }
          : undefined
      }
      onGoToRealm={() => {
        onClose();
        goToPlace(false);
      }}
      onClose={onClose}
    />
  );
};

const useTroopArts = (
  { game_id, entity_id }: NativeRows["Structure"],
  choices: readonly { type: TroopType; tier: TroopTier }[],
) => {
  const read = useCallback(
    (store: NativeFactStore) =>
      choices.map(({ type, tier }) =>
        readTroopMeaning(store, { game_id, home: entity_id, troops: { category: type, tier } }),
      ),
    [choices, entity_id, game_id],
  );
  return useNativeSelection(TROOP_MEANING_MODELS, read);
};

/** The deploy's tile is picked on the map: a sheet opened off it goes there once, as it opens. */
const useMapUnderDeploy = (goToPlace: (expedition: boolean) => void) => {
  const { isMapView } = useQuery();
  const offMap = useRef(!isMapView);
  useEffect(() => {
    if (!offMap.current) return;
    offMap.current = false;
    goToPlace(true);
  });
};

/** The order shown on the map while the sheet is open, its tile again whenever it changes; none once the sheet closes. */
const useDeployOnMap = (structureId: number, direction: Direction | null) => {
  useEffect(() => {
    showDeployOnMap({ structureId, direction });
  }, [structureId, direction]);
  useEffect(() => {
    return () => showDeployOnMap(null);
  }, []);
};
