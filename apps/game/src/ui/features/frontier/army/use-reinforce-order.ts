import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { multiplyByPrecision } from "@bibliothecadao/eternum";
import { type NativeFactStore, type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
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

export const readReinforceRange = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  army: DockArmy,
  defaultTick: number,
) => {
  const plan = readReinforcePlan(store, realm, army.explorerId, defaultTick);
  const march = plan && army.stamina && marchOn(army.stamina, plan.current);
  const range = plan && march ? reinforceRange(plan, march) : { troopsMax: 0, wheatMax: 0, max: 0 };
  return { plan, march, range };
};

export const useReinforceOrder = (realm: NativeRows["Structure"], army: DockArmy, supplyPost: number | undefined) => {
  const { setup, account } = useGame();
  const defaultTick = useCurrentDefaultTick();
  const { plan, march, range } = useNativeSelection(REINFORCE_MODELS, (store) =>
    readReinforceRange(store, realm, army, defaultTick),
  );
  const { count: shown, choose } = useTroopCount(range);
  const wheatStop = wheatStopsAt(range, shown);
  const wheat = useNativeSelection(REINFORCE_MODELS, (store) =>
    realmStock(store, safeInteger(realm.entity_id), ResourcesIds.Wheat, defaultTick),
  );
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
