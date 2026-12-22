import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { multiplyByPrecision } from "@bibliothecadao/eternum";
import { type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds } from "@bibliothecadao/types";
import { marchOn, wheatStopsAt } from "../deploy/deploy-plan";
import { useTroopCount } from "../deploy/troop-count";
import { realmStock } from "../hud/army-order";
import { type DockArmy } from "../hud/dock-armies";
import { reinforcementSource, readReinforcePlan, reinforceRange } from "./reinforce-plan";
import { playOnApplied } from "@/audio/sound-cues";

export const REINFORCE_MODELS = [
  "ExplorerTroops",
  "TileOccupancy",
  "Structure",
  "ResourceBalance",
  "ResourceProduction",
  "RealmResearch",
  "ExpeditionSite",
] as const;

export const useReinforceRange = (realm: NativeRows["Structure"], army: DockArmy) => {
  const { setup } = useGame();
  const defaultTick = useCurrentDefaultTick();
  useNativeRevision(REINFORCE_MODELS);
  const plan = readReinforcePlan(setup.store, realm, army.explorerId, defaultTick);
  const march = plan && army.stamina && marchOn(army.stamina, plan.current);
  const range = plan && march ? reinforceRange(plan, march) : { troopsMax: 0, wheatMax: 0, max: 0 };
  return { plan, march, range };
};

export const useReinforceOrder = (realm: NativeRows["Structure"], army: DockArmy, supplyPost: number | undefined) => {
  const { setup, account } = useGame();
  const defaultTick = useCurrentDefaultTick();
  const { plan, march, range } = useReinforceRange(realm, army);
  const { count: shown, choose } = useTroopCount(range);
  const wheatStop = wheatStopsAt(range, shown);
  const wheat = realmStock(setup.store, safeInteger(realm.entity_id), ResourcesIds.Wheat, defaultTick);
  const sending = useInFlight("army", army.explorerId) !== undefined;

  const reinforce = async () => {
    const signer = account.account;
    const source = reinforcementSource(setup.store, realm, army.explorerId, defaultTick, supplyPost);
    if (!signer || source === null || shown <= 0) return;
    try {
      await sendOnce("army", army.explorerId, { order: "use" }, () =>
        setup.systemCalls.explorer_add({
          signer,
          to_explorer_id: army.explorerId,
          amount: multiplyByPrecision(shown),
          supply_post: source.supplyPost,
        }),
      ).then(playOnApplied("unit.drum"));
    } catch (error) {
      toast.failed(error, words.reinforce.failed);
    }
  };

  return { plan, march, range, shown, choose, wheatStop, wheat, sending, reinforce };
};
