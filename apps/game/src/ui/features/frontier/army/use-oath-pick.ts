import { useState, useEffect } from "react";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { type DockArmy } from "../hud/dock-armies";
import type { Account } from "starknet";
import { heldOaths, holdsOath, isOathCardSwapped, oathCards, oathRerollIndex } from "@bibliothecadao/eternum";
import { oathsHeldElsewhere } from "@bibliothecadao/eternum/troop-stamina";
import { nativeFragmentConstants, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { sharedWords, formatCount } from "@bibliothecadao/types";
import { playOnApplied, playSound } from "@/audio/sound-cues";

export const REDRAW_COST = nativeFragmentConstants.ITEM_PRICE_OATH_REROLL;
export const redrawPrice = () => formatCount(REDRAW_COST, sharedWords.fragments);

const useOathsHeldElsewhere = (army: NativeRows["ArmyProgress"]): number => {
  const { store } = useNativeFacts([
    "GameRegistry",
    "SliceRules",
    "ExplorerTroops",
    "RealmSlot",
    "ArmyProgress",
    "GarrisonSlot",
    "DeepSite",
    "Guard",
  ]);
  return oathsHeldElsewhere(store, army);
};

export type Asking = { kind: "reroll"; index: number; id: number } | { kind: "replace"; lost: number; sworn: number };

export type CardReroll = {
  index: number;
  disabled: boolean;
  missing: number;
  asked: boolean;
  rerollsHeld: number;
  onReroll: () => void;
};

export const useOathPick = (
  army: DockArmy,
  progress: NativeRows["ArmyProgress"],
  fragments: number | null,
  rerollsHeld: number,
) => {
  const { setup, account } = useGame();
  const allowed = useUIStore(canIssueOrders);
  const order = useInFlight("army", army.explorerId);
  const sending = order !== undefined;
  const [chosenAt, setChosenAt] = useState(0);
  const [replacing, setReplacing] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const held = heldOaths(progress.oaths);
  const full = held.length === progress.oath_slots;
  const cards = oathCards(progress.oath_pick);
  const heldElsewhere = useOathsHeldElsewhere(progress);
  const isSworn = (id: number) => holdsOath(heldElsewhere, id);
  const picked = cards[Math.min(chosenAt, cards.length - 1)];
  const chosen = picked !== undefined && !isSworn(picked) ? picked : cards.find((id) => !isSworn(id));
  const rerollIndexOf = (id: number) => oathRerollIndex(progress.oath_pick, progress.oaths | heldElsewhere, id);
  const anyRerollable = cards.some((id) => rerollIndexOf(id) !== null);
  const canReroll = rerollsHeld > 0 || fragments !== null;
  const busy = !allowed || sending;
  useEffect(() => {
    playSound("oath.deal");
  }, [progress.oath_pick]);

  const choose = (oath: number | null, replace: number | null = null) =>
    sendOnce(
      "army",
      army.explorerId,
      oath === null ? { order: "use", oathAction: "discard" } : { order: "empower", oathAction: "choose" },
      () =>
        setup.systemCalls.choose_oath({
          signer: account.account as unknown as Account,
          explorerId: army.explorerId,
          expectedPick: progress.oath_pick,
          oath,
          replace,
        }),
    )
      .then(playOnApplied(oath === null ? "oath.discard" : "oath.sworn"))
      .catch((error: unknown) => toast.failed(error, words.oathPick.notChosen));

  const reroll = (index: number) =>
    sendOnce("army", army.explorerId, { order: "use" }, () =>
      setup.systemCalls.reroll_oath({
        signer: account.account as unknown as Account,
        explorerId: army.explorerId,
        expectedPick: progress.oath_pick,
        index,
      }),
    )
      .then(playOnApplied("oath.reroll"))
      .catch((error: unknown) => toast.failed(error, words.oathPick.notRedrawn));

  const answerAsked = (asked: Asking) =>
    asked.kind === "reroll" ? reroll(asked.index) : choose(asked.sworn, asked.lost);

  const choosing = (index: number) => {
    playSound("oath.choose");
    setChosenAt(index);
  };

  const rerollOf = (id: number): CardReroll | undefined => {
    const index = rerollIndexOf(id);
    if (index === null || !canReroll) return undefined;
    const missing = rerollsHeld > 0 ? 0 : Math.max(0, REDRAW_COST - (fragments ?? 0));
    return {
      index,
      rerollsHeld,
      asked: asking?.kind === "reroll" && asking.index === index,
      missing,
      disabled: busy || missing > 0,
      onReroll: () => setAsking({ kind: "reroll", index, id }),
    };
  };

  return {
    held,
    cards,
    chosen,
    full,
    busy,
    sending,
    oathAction: order?.oathAction,
    replacing,
    asking,
    offersReroll: canReroll && anyRerollable,
    choose,
    choosing,
    setReplacing,
    ask: setAsking,
    stopAsking: () => setAsking(null),
    answerAsked,
    cardAt: (id: number, index: number) => ({
      fresh: isOathCardSwapped(progress.oath_pick, index),
      sworn: isSworn(id),
      reroll: rerollOf(id),
    }),
  };
};
