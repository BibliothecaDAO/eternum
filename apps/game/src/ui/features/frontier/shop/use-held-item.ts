import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import type { Account } from "starknet";

import { playOnApplied } from "@/audio/sound-cues";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

import type { HeldItemPress } from "./held-item-press";
import { useShopOpener } from "./shop-opener";

type ArmyItem = Extract<ShopItemKind, "StaminaRefill" | "FillRelics">;

export interface HeldItemView {
  item: ArmyItem;
  uses: boolean;
  label: string;
  busy?: string;
  disabled: boolean;
  press: () => void;
}

const ARMY_ITEMS = {
  StaminaRefill: {
    order: "refill",
    sound: "army.refill",
    get busy() {
      return words.refilling;
    },
    get failed() {
      return words.refillFailed;
    },
  },
  FillRelics: {
    order: "relics",
    sound: "relic.chest",
    get busy() {
      return words.relic.filling;
    },
    get failed() {
      return words.relic.fillFailed;
    },
  },
} as const satisfies Record<ArmyItem, { order: string; sound: string; busy: string; failed: string }>;

export const useHeldItemOnArmy = (
  item: ArmyItem,
  explorerId: number | null,
  held: HeldItemPress | null,
): HeldItemView | undefined => {
  const { setup, account } = useGame();
  const { order, sound, busy, failed } = ARMY_ITEMS[item];
  const sending = useInFlight(order, explorerId) !== undefined;
  const commanded = useInFlight("army", explorerId) !== undefined;
  const openShop = useShopOpener();
  if (held === null || explorerId === null) return undefined;
  const uses = held.action === "use";
  const sendItem = () =>
    sendOnce(order, explorerId, true, () =>
      setup.systemCalls.use_item({ signer: account.account as unknown as Account, itemKind: item, explorerId }),
    )
      .then(playOnApplied(sound))
      .catch((error: unknown) => toast.failed(error, failed));
  return {
    item,
    uses,
    label: words.shop.itemShort(item, held.held),
    busy: sending ? busy : undefined,
    disabled: uses && (sending || (item === "FillRelics" && commanded)),
    press: uses ? () => void sendItem() : () => openShop?.(),
  };
};
