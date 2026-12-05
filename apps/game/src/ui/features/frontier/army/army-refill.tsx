import type { Account } from "starknet";
import { configManager, DEEP_DEPTH } from "@bibliothecadao/eternum";
import { nativeFragmentConstants, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeReleaseConstants } from "../../../../../../../contracts/l3/world-native/schema/client.gen";
import { useGame } from "@/hooks/context/game-context";
import { useCoarseNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { REFILLING, REFILL_FAILED, STAMINA_REFILL_WORDS } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { useAccountItemCount } from "../value/shop-items";
import { HeldItemButton, useHeldItemCommands } from "../shop/held-item";
import { heldItemPress, type HeldItemCommands, type HeldItemPress } from "../shop/held-item-press";
import { useShopOpener } from "../shop/shop-sheet";
import { useExpeditionRules } from "../frontier-home";
import { dayClock } from "../hud/day-clock";
import { playOnApplied } from "@/audio/sound-cues";

const REFILL_SHARE_MODELS = ["GameRelease", "ExplorerTroops", "ArmyDay", "ArmySlotRefills"] as const;
const MINUTE = 60;

const readNextRefillPercent = (
  store: Pick<NativeFactStore, "get" | "absenceKnown">,
  gameId: number,
  explorerId: number,
): number | null | undefined => {
  const release = store.get("GameRelease", { game_id: gameId });
  if (release === undefined) return undefined;
  if (release.release_id < nativeReleaseConstants.DECAYING_REFILLS_RELEASE) return null;
  const army = store.get("ExplorerTroops", { game_id: gameId, explorer_id: BigInt(explorerId) });
  const armyDay = store.get("ArmyDay", { game_id: gameId, explorer_id: BigInt(explorerId) });
  if (!army || !armyDay || !("Slot" in army.troops.stamina)) return undefined;
  const key = { game_id: gameId, structure_id: army.owner, epoch: armyDay.day, slot: army.troops.stamina.Slot };
  const used =
    store.get("ArmySlotRefills", key)?.used ?? (store.absenceKnown("ArmySlotRefills", key).known ? 0 : undefined);
  return used === undefined ? undefined : (nativeFragmentConstants.STAMINA_REFILL_PERCENTS[used] ?? 0);
};

const useNextRefillPercent = (explorerId: number): number | null | undefined => {
  const { setup } = useGame();
  useNativeRevision(REFILL_SHARE_MODELS);
  return readNextRefillPercent(setup.store, configManager.getActiveGameId(), explorerId);
};

const RefillTomorrow = ({ press }: { press: HeldItemPress }) => {
  const rules = useExpeditionRules();
  const now = useCoarseNowSeconds(MINUTE);
  const secondsLeft = rules ? dayClock(rules, now).secondsLeft : undefined;
  return (
    <HeldItemButton
      item="StaminaRefill"
      press={press}
      spent
      label={STAMINA_REFILL_WORDS.backIn(secondsLeft)}
      onUse={() => undefined}
      onShop={() => undefined}
    />
  );
};

export const staminaRefillPress = (
  army: Pick<DockArmy, "stamina" | "ethereal">,
  commands: HeldItemCommands,
  held: number | undefined,
) =>
  army.stamina !== undefined && army.ethereal !== DEEP_DEPTH && army.stamina.current < army.stamina.max
    ? heldItemPress(held, commands)
    : null;

export const useArmyShowsRefill = (army: Pick<DockArmy, "stamina" | "ethereal">): boolean =>
  staminaRefillPress(army, useHeldItemCommands(), useAccountItemCount("StaminaRefill")) !== null;

export const ArmyRefill = ({ army }: { army: DockArmy }) => {
  const { setup, account } = useGame();
  const commands = useHeldItemCommands();
  const held = useAccountItemCount("StaminaRefill");
  const percent = useNextRefillPercent(army.explorerId);
  const sending = useInFlight("refill", army.explorerId) !== undefined;
  const openShop = useShopOpener();
  const press = staminaRefillPress(army, commands, held);
  if (press === null || (press.action === "use" && percent === undefined)) return null;
  if (percent === 0) return <RefillTomorrow press={press} />;
  const useRefill = () =>
    sendOnce("refill", army.explorerId, true, () =>
      setup.systemCalls.use_item({
        signer: account.account as unknown as Account,
        itemKind: "StaminaRefill",
        explorerId: army.explorerId,
      }),
    )
      .then(playOnApplied("army.refill"))
      .catch((error: unknown) => toast.failed(error, REFILL_FAILED));
  return (
    <HeldItemButton
      item="StaminaRefill"
      press={press}
      busy={sending ? REFILLING : undefined}
      label={typeof percent === "number" ? STAMINA_REFILL_WORDS.restores(percent, press.held) : undefined}
      onUse={useRefill}
      onShop={() => openShop?.()}
    />
  );
};
