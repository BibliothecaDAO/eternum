import { useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { words } from "@/ui/design-system/kit/words";
import { configManager } from "@bibliothecadao/eternum";
import { type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { frontierTroopName, getDirectionBetweenAdjacentHexes } from "@bibliothecadao/types";
import { useCallback, useRef } from "react";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import { usePickArmy } from "./army-opens";
import { useFrameSheet } from "../use-frame-sheet";
import { type TransferOrder, transferScreen, type TransferView } from "./transfer-screen";
import { type TransferPair, useTransferOrder } from "./use-transfer-order";

/**
 * The transfer the map has selected: the picked army acting on the tile of another of the realm's armies beside it
 * (the picked army's Help order there). Null for anything else, and for a viewer, who orders no army.
 */
export const useSelectedTransfer = (realm: NativeRows["Structure"] | null): TransferPair | null => {
  const armies = useDockArmies(realm);
  const selection = useUIStore((state) => state.mapSelection);
  const ordersAllowed = useUIStore(canIssueOrders);
  const target =
    ordersAllowed && selection?.kind === "army" && selection.tile && selection.tile !== "own" ? selection : null;
  const select = useCallback(
    (store: NativeFactStore) =>
      target?.tile && target.tile !== "own" ? readTransferPair(store, armies, target.entityId, target.tile) : null,
    [armies, target],
  );
  const pair = useTickSelection(TRANSFER_PAIR_MODELS, select);
  const last = useRef<{ selection: typeof target; pair: TransferPair } | null>(null);
  if (!target) {
    last.current = null;
    return null;
  }
  if (pair) {
    last.current = { selection: target, pair };
    return pair;
  }
  return last.current?.selection === target ? last.current.pair : null;
};

const TRANSFER_PAIR_MODELS = ["TileOccupancy", "ExplorerTroops"] as const;

const readTransferPair = (
  store: NativeFactStore,
  armies: DockArmy[],
  pickedId: number,
  tile: { col: number; row: number },
): TransferPair | null => {
  const gameId = configManager.getActiveGameId();
  const at = (army: DockArmy) => {
    const stands = store.entityOccupancy(gameId, army.explorerId);
    return stands ? { col: stands.col, row: stands.row } : null;
  };
  const picked = armies.find((army) => army.explorerId === pickedId);
  const tapped = armies.find((army) => {
    const stands = army.explorerId === pickedId ? null : at(army);
    return stands?.col === tile.col && stands.row === tile.row;
  });
  const pickedAt = picked && at(picked);
  const tappedAt = tapped && at(tapped);
  if (!picked || !tapped || !pickedAt || !tappedAt) return null;
  if (getDirectionBetweenAdjacentHexes(pickedAt, tappedAt) === null) return null;
  return { picked, tapped, pickedAt, tappedAt };
};

/**
 * Troops sent from the picked army to the one tapped beside it: the map has chosen which army goes into which (owner,
 * 26 October 2026: the quick splits are "not needed since the player do it from the map"). The one control is the
 * amount sent, from none up to all the picked army holds, typed or dragged, and it opens at all: a merge (owner, the
 * same evening: "why doesnt it go from 0 to 600 with 600 (max picked)"). The cards say what happens, not a paragraph:
 * each army's troops and stamina now and after, and an army a merge empties faded. The one
 * verb names the army that stays. The game moves troops between alike armies only, within the receiving realm's limit.
 */
export const TransferTroopsSheet = ({
  realm,
  pair,
  onClose,
}: {
  realm: NativeRows["Structure"];
  pair: TransferPair;
  onClose: () => void;
}) => (
  <TransferAmount
    key={`${pair.picked.explorerId}:${pair.tapped.explorerId}`}
    realm={realm}
    pair={pair}
    onClose={onClose}
  />
);

const TransferAmount = ({
  realm,
  pair,
  onClose,
}: {
  realm: NativeRows["Structure"];
  pair: TransferPair;
  onClose: () => void;
}) => {
  const openArmy = usePickArmy();
  const order = useTransferOrder(realm, pair, onClose);
  const view: TransferView = { state: transferState(pair, order, openArmy), close: onClose };
  useFrameSheet({
    label: words.transferTroops.title,
    size: "tall",
    close: onClose,
    build: (space) => transferScreen(view, space),
  });
  return null;
};

const transferState = (
  { picked, tapped }: TransferPair,
  order: ReturnType<typeof useTransferOrder>,
  openArmy: (explorerId: number) => void,
): TransferView["state"] => {
  const { missingBody, refusal, sending } = order;
  const { transferTroops } = words;
  if (missingBody && !sending) return { kind: "gone", line: transferTroops.noTroops(missingBody, refusal !== null) };
  if (!holdsSameTroops(picked, tapped))
    return { kind: "unalike", line: transferTroops.unalike(picked.label, tapped.label) };
  return { kind: "order", ...transferOrder({ picked, tapped }, order, openArmy) };
};

const holdsSameTroops = ({ troopsFact: one }: DockArmy, { troopsFact: other }: DockArmy): boolean =>
  one.category === other.category && one.tier === other.tier;

const transferOrder = (
  { picked, tapped }: Pick<TransferPair, "picked" | "tapped">,
  order: ReturnType<typeof useTransferOrder>,
  openArmy: (explorerId: number) => void,
): TransferOrder => {
  const { source, target, most, cap, sent, refusal, waitingArmy, isConfirming } = order;
  const isKnown = source.known && target.known;
  return {
    notices: [refusal, isKnown ? null : words.transferTroops.waiting].filter((line) => line !== null),
    from: sideOf(picked, { after: source.count - sent, leaves: order.fullMerge }),
    to: sideOf(tapped, { after: target.count + sent, leaves: false, staminaAfter: order.staminaAfter }),
    oathReady: waitingArmy ? { open: () => openArmy(waitingArmy.explorerId) } : undefined,
    amount: {
      label: words.transferTroops.amount(picked.label, tapped.label),
      sent,
      most,
      held: source.count,
      choose: order.choose,
    },
    ends: order.outcome.ends,
    cap: most < source.count ? cap : undefined,
    verb: sent > 0 ? order.verb : words.transferTroops.pick,
    valid: order.valid,
    sending: order.sending,
    send: () => void order.press(),
    asking: isConfirming ? { question: order.question, keep: order.cancel } : undefined,
    hasAsked: order.hasAsked,
  };
};

const sideOf = (
  { label, art, troops, stamina, troopsFact }: DockArmy,
  { after, leaves, staminaAfter }: { after: number; leaves: boolean; staminaAfter?: number },
): TransferOrder["from"] => ({
  name: frontierTroopName(troopsFact.category) ?? label,
  art,
  troops,
  after,
  leaves,
  stamina: stamina && { now: Math.floor(stamina.current), max: stamina.max, after: staminaAfter },
});
