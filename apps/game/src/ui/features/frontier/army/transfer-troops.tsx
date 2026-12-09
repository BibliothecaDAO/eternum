import { useNativeRevision, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useGame } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { Icon } from "@/ui/design-system/icon";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import {
  AmountInput,
  HudButton,
  HudConfirm,
  HudNotice,
  HudSheet,
  HudWindowFoot,
} from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import {
  configManager,
  getBlockTimestamp,
  hasTransferLoadout,
  multiplyByPrecision,
  troopTransferOutcome,
} from "@bibliothecadao/eternum";
import { currentArmy, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  formatAmount,
  getDirectionBetweenAdjacentHexes,
  RESOURCE_PRECISION,
  type TroopTier,
} from "@bibliothecadao/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Account } from "starknet";

import { AmountRange } from "../amount-range";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { usePickArmy } from "./army-opens";
import {
  plainTransferBody,
  readArmyTransferLoadout,
  TransferLoadoutRow,
  transferRefusal,
  transferChange,
  type TransferReview,
  useTransferVerbFocus,
  handleTransferFailure,
  isTransferOutcomeRefusal,
} from "../troop-transfer-review";
import { playOnApplied } from "@/audio/sound-cues";

/** Two of the realm's armies standing side by side: the one picked, the one tapped, and where the tapped one stands. */
type TransferPair = {
  picked: DockArmy;
  tapped: DockArmy;
  pickedAt: { col: number; row: number };
  tappedAt: { col: number; row: number };
};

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
  <HudSheet label={words.transferTroops.title} onClose={onClose}>
    <TransferAmount
      key={`${pair.picked.explorerId}:${pair.tapped.explorerId}`}
      realm={realm}
      pair={pair}
      onClose={onClose}
    />
  </HudSheet>
);

const TransferAmount = ({
  realm,
  pair: { picked, tapped },
  onClose,
}: {
  realm: NativeRows["Structure"];
  pair: TransferPair;
  onClose: () => void;
}) => {
  const {
    setup: { systemCalls, store },
  } = useGame();
  const now = useCurrentDefaultTick();
  const pickArmy = usePickArmy();
  useNativeRevision([
    "ExplorerTroops",
    "ArmyProgress",
    "ArmyRelics",
    "ArmyRelicEffect",
    "DeepArmy",
    "ArmySlot",
    "TileOccupancy",
    "Structure",
    "SliceRules",
    "GameRegistry",
  ]);
  const game_id = configManager.getActiveGameId();
  const account = useAccountStore((state) => state.account);
  const sending = useInFlight("army", picked.explorerId) !== undefined;
  const cap = configManager.getMaxArmySize(realm.base.level, tapped.troopsFact.tier as TroopTier);

  const read = (clock = now) => {
    const body = (id: number) => {
      const row = store.get("ExplorerTroops", { game_id, explorer_id: id });
      const count = row ? Number(currentArmy(store, row, clock).troops.count) / RESOURCE_PRECISION : 0;
      const loadout = count > 0 ? readArmyTransferLoadout(store, game_id, id, clock) : null;
      const epoch = store.subscriptionScope().known?.expedition?.day;
      const slot =
        row && "Slot" in row.troops.stamina && epoch !== undefined && epoch >= 0
          ? store.get("ArmySlot", {
              game_id,
              structure_id: row.owner,
              epoch: BigInt(epoch),
              slot: row.troops.stamina.Slot,
            })
          : undefined;
      const tile = store.entityOccupancy(game_id, id);
      return { ...plainTransferBody("army", count), ...loadout, known: loadout !== null, tile, slot };
    };
    const source = body(picked.explorerId);
    const target = body(tapped.explorerId);
    const most = Math.min(source.count, Math.max(0, cap - target.count));
    return { source, target, most, armyLabel: tapped.label };
  };
  const state = read();
  const { source, target, most } = state;
  const [amount, setAmount] = useState(most);
  const [confirmed, setConfirmed] = useState<TransferReview | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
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
  const verb = fullMerge ? words.transferTroops.merge(tapped.label) : words.transferTroops.move(sent, tapped.label);
  const isConfirming = confirmed !== null && (confirmed.signature === snapshot || sending);
  const verbRef = useTransferVerbFocus(isConfirming);
  useEffect(() => {
    bodyRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [snapshot, isConfirming, refusal]);
  useEffect(() => {
    if (amount > most) setAmount(most);
    if (confirmed !== null && confirmed.signature !== snapshot && !sending) {
      setConfirmed(null);
      setRefusal(transferChange(confirmed.outcome, state, confirmed.sent, false));
    }
  }, [amount, confirmed, most, sending, snapshot, state]);

  const press = async () => {
    if (!account || !valid || sending) return;
    const fresh = read(getBlockTimestamp().currentDefaultTick);
    if (fresh.most < sent || snapshotOf(fresh) !== snapshot) {
      setConfirmed(null);
      setRefusal(transferChange(outcome, fresh, sent, false));
      return;
    }
    if (hasTransferLoadout(outcome.ends) && !isConfirming) {
      setConfirmed({ signature: snapshot, outcome, sent });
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
      const notice = isTransferOutcomeRefusal(error) ? transferRefusal(error, sent, false, tapped.label) : undefined;
      const latest = notice ? read(getBlockTimestamp().currentDefaultTick) : undefined;
      setRefusal(
        latest && snapshotOf(latest) !== snapshot ? transferChange(outcome, latest, sent, false) : (notice ?? null),
      );
      if (!notice) handleTransferFailure(error, words.transferTroops.failed, onClose);
    }
  };

  if (missingBody && !sending)
    return (
      <>
        <HudNotice tone="warn" line={words.transferTroops.noTroops(missingBody, refusal !== null)} />
        <HudWindowFoot>
          <HudButton kind="quiet" onClick={onClose}>
            {words.close}
          </HudButton>
        </HudWindowFoot>
      </>
    );
  const alike =
    picked.troopsFact.category === tapped.troopsFact.category && picked.troopsFact.tier === tapped.troopsFact.tier;
  if (!alike) return <HudNotice tone="warn" line={words.transferTroops.unalike(picked.label, tapped.label)} />;

  if (isConfirming)
    return (
      <div ref={bodyRef}>
        <HudConfirm
          question={question}
          verb={verb}
          tone="bad"
          busy={sending ? words.transferTroops.sending : undefined}
          onConfirm={press}
          onCancel={() => setConfirmed(null)}
        >
          <TransferLoadoutRow tone="bad" loadout={outcome.ends} />
        </HudConfirm>
      </div>
    );

  return (
    <div ref={bodyRef} className="flex flex-col gap-3">
      {refusal && <HudNotice tone="warn" line={refusal} />}
      {(!source.known || !target.known) && <HudNotice tone="warn" line={words.transferTroops.waiting} />}
      <div className="ui-transfer__preview">
        <ArmySide army={picked} after={source.count - sent} leaves={fullMerge} staminaAfter={undefined} />
        <Icon name="transfer" size={28} />
        <ArmySide army={tapped} after={target.count + sent} leaves={false} staminaAfter={staminaAfter} />
      </div>
      {waitingArmy ? (
        <HudNotice
          tone="warn"
          line={words.transferTroops.oathReady}
          fix={{ label: words.oathPick.title, onClick: () => pickArmy(waitingArmy.explorerId) }}
        />
      ) : (
        <>
          <div className="flex items-center gap-2">
            <AmountInput
              label={words.transferTroops.amount(picked.label, tapped.label)}
              value={sent}
              max={most}
              onChange={(n) => {
                setAmount(n);
                setRefusal(null);
              }}
            />
            <span className="flex-1">
              <AmountRange
                label={words.transferTroops.amount(picked.label, tapped.label)}
                icon={picked.art}
                value={sent}
                min={0}
                max={source.count}
                stop={most}
                onChange={(n) => {
                  setAmount(n);
                  setRefusal(null);
                }}
              />
            </span>
          </div>
          <TransferLoadoutRow tone="bad" loadout={outcome.ends} />
        </>
      )}
      <HudWindowFoot note={most < source.count ? words.transferTroops.cap(cap) : undefined}>
        <HudButton kind="quiet" onClick={onClose}>
          {words.cancel}
        </HudButton>
        <HudButton
          ref={verbRef}
          kind="primary"
          icon="transfer"
          disabled={!valid}
          busy={sending ? words.transferTroops.sending : undefined}
          onClick={press}
        >
          {sent > 0 ? verb : words.transferTroops.pick}
        </HudButton>
      </HudWindowFoot>
    </div>
  );
};

/**
 * A full transfer removes the source army; the target keeps its captured training.
 */
const ArmySide = ({
  army,
  after,
  leaves,
  staminaAfter,
}: {
  army: DockArmy;
  after: number;
  leaves: boolean;
  staminaAfter: number | undefined;
}) => {
  return (
    <div className="flex flex-col items-center gap-1 rounded-lg border border-hud-line bg-hud-well p-2">
      <span
        className={cn(
          "flex size-12 items-center justify-center overflow-hidden rounded-full border-2 bg-hud-surface",
          leaves ? "border-hud-bad opacity-50 grayscale" : "border-hud-good",
        )}
      >
        <Icon name={army.art} size={44} />
      </span>
      <span className="text-hud-body text-hud-strong">{army.label}</span>
      {army.stamina && (
        <span className="flex items-center gap-1 text-hud-label text-hud-muted tabular-nums">
          <Icon name="stamina" size={16} />
          {formatAmount(Math.floor(army.stamina.current))}/{formatAmount(army.stamina.max)}
          {staminaAfter !== undefined && staminaAfter < Math.floor(army.stamina.current) && (
            <>
              <span>→</span>
              <span className="text-hud-bad">{formatAmount(staminaAfter)}</span>
            </>
          )}
        </span>
      )}
      <span className="flex items-center gap-1 tabular-nums">
        <span className="text-hud-label text-hud-muted">{formatAmount(army.troops)}</span>
        <span className="text-hud-muted">→</span>
        <span
          className={cn(
            "text-hud-title",
            after === 0 ? "text-hud-bad" : after === army.troops ? "text-hud-ink" : "text-hud-gold",
          )}
        >
          {formatAmount(after)}
        </span>
      </span>
    </div>
  );
};
