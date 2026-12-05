import type { Account } from "starknet";
import { configManager, DEEP_DEPTH } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeReleaseConstants } from "../../../../../../../contracts/l3/world-native/schema/client.gen";
import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { toast } from "@/ui/features/event-feed/notify";
import { DAILY_REFILL_WORDS, REFILLING, REFILL_FAILED } from "@/ui/design-system/kit/words";

import type { DockArmy } from "../hud/dock-armies";
import { useAccountItemCount } from "../value/shop-items";
import { HeldItemButton, useHeldItemCommands } from "../shop/held-item";
import { heldItemPress, type HeldItemCommands } from "../shop/held-item-press";
import { useShopOpener } from "../shop/shop-sheet";
import { playOnApplied } from "@/audio/sound-cues";

const DAILY_REFILL_MODELS = ["GameRelease", "ExplorerTroops", "ArmyDay", "Structure", "DailyRefills"] as const;

const readRefillsLeftToday = (
  store: Pick<NativeFactStore, "get" | "absenceKnown">,
  gameId: number,
  explorerId: number,
): number | null | undefined => {
  const release = store.get("GameRelease", { game_id: gameId });
  if (release === undefined) return undefined;
  if (release.release_id < nativeReleaseConstants.DAILY_REFILLS_RELEASE) return null;
  const army = store.get("ExplorerTroops", { game_id: gameId, explorer_id: BigInt(explorerId) });
  const armyDay = store.get("ArmyDay", { game_id: gameId, explorer_id: BigInt(explorerId) });
  const home = army && store.get("Structure", { game_id: gameId, entity_id: army.owner });
  if (!army || !armyDay || !home) return undefined;
  const key = { game_id: gameId, home: army.owner, day: armyDay.day };
  const used = store.get("DailyRefills", key)?.used ?? (store.absenceKnown("DailyRefills", key).known ? 0 : undefined);
  return used === undefined ? undefined : Math.max(0, home.base.troop_max_explorer_count - used);
};

const useRefillsLeftToday = (explorerId: number): number | null | undefined => {
  const { setup } = useGame();
  useNativeRevision(DAILY_REFILL_MODELS);
  return readRefillsLeftToday(setup.store, configManager.getActiveGameId(), explorerId);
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
  const left = useRefillsLeftToday(army.explorerId);
  const sending = useInFlight("refill", army.explorerId) !== undefined;
  const openShop = useShopOpener();
  const press = staminaRefillPress(army, commands, held);
  if (press === null || (press.action === "use" && left === undefined)) return null;
  const spent = press.action === "use" && left === 0;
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
      label={
        press.action === "use" && typeof left === "number"
          ? DAILY_REFILL_WORDS.button(Math.min(press.held, left))
          : undefined
      }
      spent={spent}
      onUse={spent ? () => toast.info(DAILY_REFILL_WORDS.usedToday) : useRefill}
      onShop={() => openShop?.()}
    />
  );
};
