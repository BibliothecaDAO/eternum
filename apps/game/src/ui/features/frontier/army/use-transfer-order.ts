import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useGame } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { words } from "@/ui/design-system/kit/words";
import {
  configManager,
  getBlockTimestamp,
  hasTransferLoadout,
  multiplyByPrecision,
  troopTransferOutcome,
} from "@bibliothecadao/eternum";
import { currentArmy, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { getDirectionBetweenAdjacentHexes, RESOURCE_PRECISION, type TroopTier } from "@bibliothecadao/types";
import { useEffect, useState } from "react";
import type { Account } from "starknet";
import { type DockArmy } from "../hud/dock-armies";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import {
  plainTransferBody,
  readArmyTransferLoadout,
  transferRefusal,
  transferChange,
  type TransferReview,
  handleTransferFailure,
  isTransferOutcomeRefusal,
} from "../troop-transfer-review";
import { playOnApplied } from "@/audio/sound-cues";
import { resolveExplorerTroops, SLOT_MODELS } from "@bibliothecadao/eternum/troop-stamina";

export type TransferPair = {
  picked: DockArmy;
  tapped: DockArmy;
  pickedAt: { col: number; row: number };
  tappedAt: { col: number; row: number };
};

const TRANSFER_MODELS = [
  "ExplorerTroops",
  "ArmyProgress",
  "ArmyRelics",
  "ArmyRelicEffect",
  "DeepArmy",
  "PowerEffects",
  ...SLOT_MODELS,
  "TileOccupancy",
  "Structure",
  "SliceRules",
  "GameRegistry",
] as const;

export const useTransferOrder = (
  realm: NativeRows["Structure"],
  { picked, tapped }: TransferPair,
  onClose: () => void,
) => {
  const {
    setup: { systemCalls, store },
  } = useGame();
  const now = useCurrentDefaultTick();
  const game_id = configManager.getActiveGameId();
  const account = useAccountStore((state) => state.account);
  const sending = useInFlight("army", picked.explorerId) !== undefined;
  const cap = configManager.getMaxArmySize(realm.base.level, tapped.troopsFact.tier as TroopTier);

  const read = (clock = now) => {
    const body = (id: number) => {
      const row = store.get("ExplorerTroops", { game_id, explorer_id: id });
      const count = row ? Number(currentArmy(store, row, clock).troops.count) / RESOURCE_PRECISION : 0;
      const loadout = count > 0 ? readArmyTransferLoadout(store, game_id, id, clock) : null;
      const bar = row ? resolveExplorerTroops(store, row, clock)?.stamina : undefined;
      const tile = store.entityOccupancy(game_id, id);
      return { ...plainTransferBody("army", count), ...loadout, known: loadout !== null, tile, bar };
    };
    const source = body(picked.explorerId);
    const target = body(tapped.explorerId);
    const most = Math.min(source.count, Math.max(0, cap - target.count));
    return { source, target, most, armyLabel: tapped.label };
  };
  const state = useNativeSelection(TRANSFER_MODELS, () => read());
  const { source, target, most } = state;
  const [amount, setAmount] = useState(most);
  const [confirmed, setConfirmed] = useState<TransferReview | null>(null);
  const [hasAsked, setHasAsked] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const sent = Math.min(amount, most);
  const outcome = troopTransferOutcome(source, target, sent);
  const snapshotOf = (readState: ReturnType<typeof read>) =>
    JSON.stringify({ sent, ...readState }, (key, value) =>
      key === "secondsLeft" ? undefined : typeof value === "bigint" ? String(value) : value,
    );
  const snapshot = snapshotOf(state);
  const sourceEmpty = source.count === 0;
  const missingBody = sourceEmpty ? words.transferTroops.army : target.count === 0 ? tapped.label : null;
  const fullMerge = outcome.expectation.expected_source_ends;
  const staminaAfter =
    fullMerge && tapped.stamina && picked.stamina
      ? Math.min(tapped.stamina.current, picked.stamina.current, tapped.stamina.max)
      : undefined;
  const waitingArmy = source.waiting ? picked : target.waiting ? tapped : null;
  const valid = source.known && target.known && !waitingArmy && sent > 0 && (!fullMerge || staminaAfter !== undefined);
  const question = words.transferTroops.mergeQuestion(sent, tapped.label);
  const verb = fullMerge ? words.transferTroops.merge : words.transferTroops.move(sent);
  const isConfirming = confirmed !== null && (confirmed.signature === snapshot || sending);
  useEffect(() => {
    if (amount > most) setAmount(most);
    if (confirmed !== null && confirmed.signature !== snapshot && !sending) {
      setConfirmed(null);
      setRefusal(transferChange(confirmed.outcome, state, confirmed.sent, false, words.transferTroops));
    }
  }, [amount, confirmed, most, sending, snapshot, state]);

  const press = async () => {
    if (!account || !valid || sending) return;
    const fresh = read(getBlockTimestamp().currentDefaultTick);
    if (fresh.most < sent || snapshotOf(fresh) !== snapshot) {
      setConfirmed(null);
      setRefusal(transferChange(outcome, fresh, sent, false, words.transferTroops));
      return;
    }
    if (hasTransferLoadout(outcome.ends) && !isConfirming) {
      setConfirmed({ signature: snapshot, outcome, sent });
      setHasAsked(true);
      return;
    }
    const { tile: from } = fresh.source;
    const { tile: to } = fresh.target;
    const direction = from && to ? getDirectionBetweenAdjacentHexes(from, to) : null;
    if (direction === null) {
      setConfirmed(null);
      setRefusal(words.transferTroops.changed);
      return;
    }
    try {
      const applied = await sendOnce("army", picked.explorerId, { order: "move", keepCardOnFailure: true }, () =>
        systemCalls.explorer_explorer_swap({
          signer: account as unknown as Account,
          from_explorer_id: picked.explorerId,
          to_explorer_id: tapped.explorerId,
          to_explorer_direction: direction,
          count: multiplyByPrecision(sent),
          ...outcome.expectation,
        }),
      ).then(playOnApplied("army.transfer"));
      if (applied !== null) onClose();
    } catch (error) {
      setConfirmed(null);
      const notice = isTransferOutcomeRefusal(error)
        ? transferRefusal(error, sent, false, words.transferTroops, tapped.label)
        : undefined;
      const latest = notice ? read(getBlockTimestamp().currentDefaultTick) : undefined;
      setRefusal(
        latest && snapshotOf(latest) !== snapshot
          ? transferChange(outcome, latest, sent, false, words.transferTroops)
          : (notice ?? null),
      );
      if (!notice) handleTransferFailure(error, words.transferTroops.failed, words.transferTroops.noAnswer, onClose);
    }
  };

  const choose = (count: number) => {
    setAmount(count);
    setRefusal(null);
  };

  return {
    source,
    target,
    most,
    cap,
    sent,
    outcome,
    refusal,
    sending,
    missingBody,
    fullMerge,
    staminaAfter,
    waitingArmy,
    valid,
    question,
    verb,
    isConfirming,
    hasAsked,
    choose,
    press,
    cancel: () => setConfirmed(null),
  };
};
