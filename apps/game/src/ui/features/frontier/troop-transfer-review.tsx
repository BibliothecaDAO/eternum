import { useEffect, useRef } from "react";
import { ActionNotAppliedError, isDefinitelyNotApplied } from "@/sync/action-outcome";
import { contractReasonOf } from "@bibliothecadao/provider";
import { toast } from "@/ui/features/event-feed/notify";
import { HudRanked } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import {
  canGuardWithRelic,
  emptyTransferLoadout,
  hasTransferLoadout,
  heldOaths,
  troopTransferOutcome,
  type TransferBody,
  type TransferLoadout,
  type TransferRelicEffect,
} from "@bibliothecadao/eternum";
import { armyStaminaLevel } from "@bibliothecadao/eternum/troop-stamina";
import { nativeRuleConstants, type DeepGarrison, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { ActionRefusedError, formatDuration, rankedText } from "@bibliothecadao/types";
import { oathName } from "./army/oath-details";
import { readArmyRelics } from "./relics/army-relics";
import { relicRankedName } from "./relics/relic-catalog";
import type { UnitRelicBoost } from "./troops/unit-details-popover";

export function readArmyTransferLoadout(store: NativeFactStore, game_id: number, explorer_id: number, now: number) {
  const progress = store.get("ArmyProgress", { game_id, explorer_id });
  const relics = readArmyRelics(store, game_id, explorer_id, now);
  const staminaLevel = armyStaminaLevel(store, game_id, explorer_id);
  if (!progress || !relics || staminaLevel === undefined) return null;
  return {
    waiting: progress.oath_pick !== 0,
    loadout: {
      oaths: progress.oaths,
      active: relics.running.map((effect) => ({ ...effect, expiresAt: now + effect.secondsLeft })),
      unused: relics.byKind.flatMap(({ kind, carriedRank }) => (carriedRank > 0 ? [{ kind, rank: carriedRank }] : [])),
      staminaLevel,
      oathSlots: progress.oath_slots,
    } satisfies TransferLoadout,
  };
}

export function activeGuardRelics(garrison: DeepGarrison, now: number): UnitRelicBoost[] {
  const {
    troops: { boosts },
    antidote,
  } = garrison;
  const active: UnitRelicBoost[] = [];
  if (boosts.incr_damage_dealt_percent_num > 0 && boosts.incr_damage_dealt_end_at > now) {
    active.push({
      kind: "Blade",
      percentBps: boosts.incr_damage_dealt_percent_num,
      secondsLeft: boosts.incr_damage_dealt_end_at - now,
    });
  }
  if (boosts.decr_damage_gotten_percent_num > 0 && boosts.decr_damage_gotten_end_at > now) {
    active.push({
      kind: "Ward",
      percentBps: boosts.decr_damage_gotten_percent_num,
      secondsLeft: boosts.decr_damage_gotten_end_at - now,
    });
  }
  if (antidote && antidote.rank > 0 && Number(antidote.expires_at) > now) {
    active.push({ kind: "Antidote", rank: antidote.rank, secondsLeft: Number(antidote.expires_at) - now });
  }
  return active;
}

export function readGuardTransferLoadout(holder: DeepGarrison | undefined, clock: number): TransferLoadout {
  if (!holder) return emptyTransferLoadout;
  return {
    ...emptyTransferLoadout,
    oaths: holder.oaths,
    active: activeGuardRelics(holder, clock).map((relic) => ({
      kind: relic.kind,
      rank:
        relic.kind === "Antidote"
          ? relic.rank
          : relic.percentBps /
            (relic.kind === "Blade" ? nativeRuleConstants.RELIC_BLADE_BPS : nativeRuleConstants.RELIC_WARD_BPS),
      secondsLeft: relic.secondsLeft,
      expiresAt: clock + relic.secondsLeft,
    })),
  };
}

function activeTime(relic: TransferRelicEffect) {
  return words.relic.timeLeft(formatDuration(relic.secondsLeft, { days: false }));
}

export const TransferLoadoutRow = ({ loadout, tone }: { loadout: TransferLoadout; tone: "good" | "bad" }) => {
  if (!hasTransferLoadout(loadout)) return null;
  return (
    <div className="flex flex-col gap-1" data-transfer-loadout={tone}>
      <b className={tone === "good" ? "text-hud-good" : "text-hud-bad"}>
        {tone === "good" ? words.deep.enters : words.transferTroops.ends}
      </b>
      {loadout.oaths !== 0 && (
        <span>{words.transferTroops.oaths(heldOaths(loadout.oaths).map(oathName).join(", "))}</span>
      )}
      {loadout.active.map((relic) => (
        <span key={relic.kind}>
          <HudRanked words={relicRankedName(relic)} /> · {activeTime(relic)}
        </span>
      ))}
      {loadout.unused.map((relic) => (
        <span key={relic.kind}>
          <HudRanked words={relicRankedName(relic)} /> · {words.relic.unused}
        </span>
      ))}
      {Boolean(loadout.staminaLevel) && <span>{words.transferTroops.stamina(loadout.staminaLevel!)}</span>}
      {Boolean(loadout.oathSlots) && <span>{words.researchTree.oathSlots(loadout.oathSlots!)}</span>}
    </div>
  );
};

export function deepTransferEnds(loadout: TransferLoadout): TransferLoadout {
  const { oaths, active, unused } = loadout;
  return { oaths, active, unused };
}

export const hasSlotLoadout = (loadout: TransferLoadout) =>
  Boolean(loadout.oaths || loadout.active.some(canGuardWithRelic));

export function reinforceNotice(slot: TransferLoadout, ends: TransferLoadout, lastGuard: boolean) {
  if (hasSlotLoadout(slot)) {
    const names = [
      ...heldOaths(slot.oaths).map(oathName),
      ...slot.active.map((relic) => `${rankedText(relicRankedName(relic))} · ${activeTime(relic)}`),
    ];
    return { tone: undefined, line: words.deep.keepsLoadout(names.join(", ")) };
  }
  if (!hasTransferLoadout(ends)) return null;
  const lines: string[] = [words.deep.bareSlot];
  if (hasSlotLoadout(ends)) {
    lines.push(words.deep.emptyFirst);
    if (lastGuard) lines.push(words.deep.undefendedBetween);
  }
  return { tone: "warn" as const, line: lines.join(" ") };
}

export function activateFirst(loadout: TransferLoadout) {
  const names = loadout.unused.filter(canGuardWithRelic).map((relic) => rankedText(relicRankedName(relic)));
  const last = names.pop();
  if (!last) return undefined;
  const namesWithLast = names.length ? `${names.join(", ")} and ${last}` : last;
  return words.deep.activateFirst(namesWithLast, names.length > 0);
}

export type TakeGuard = { count: number; enters: TransferLoadout; ends: TransferLoadout; notice?: string };

export function guardTheTake(army: TransferBody) {
  const outcome = troopTransferOutcome(army, plainTransferBody("deep-slot", 0), army.count);
  const guard: TakeGuard = {
    count: army.count,
    enters: outcome.enters,
    ends: deepTransferEnds(outcome.ends),
    notice: activateFirst(army.loadout),
  };
  return { guard, expectation: outcome.expectation };
}

export function transferRefusal(reason: unknown, count: number, withdraw = false, recipient?: string) {
  const message = contractReasonOf(reason) ?? "";
  if (!withdraw && message.includes("transfer source now ends")) return words.transferTroops.sourceNowEnds(count);
  if (message.includes("transfer slot is now empty")) return words.transferTroops.slotNowEmpty;
  if (message.includes("transfer slot now holds troops") || message.includes("slot belongs to another player"))
    return words.transferTroops.slotNowHeld;
  if (recipient && message.includes("target explorer is dead")) return words.transferTroops.noTroops(recipient, true);
  if (message.includes("transfer source has no troops"))
    return words.transferTroops.noTroops(withdraw ? words.transferTroops.slot : words.transferTroops.army, true);
  if (
    message.includes("transfer source no longer ends") ||
    message.includes("transfer loadout changed") ||
    message.includes("insufficient source troops") ||
    message.includes("transfer source now ends") ||
    message.includes("target explorer is dead")
  )
    return words.transferTroops.changed;
}

export function handleTransferFailure(error: unknown, failed: string, close: () => void) {
  if (error instanceof ActionRefusedError || isDefinitelyNotApplied(error)) {
    toast.failed(error, failed);
    return;
  }
  close();
  toast.warning(words.transferTroops.noAnswer);
}

export const isTransferOutcomeRefusal = (error: unknown) =>
  error instanceof ActionNotAppliedError || error instanceof ActionRefusedError;

export const plainTransferBody = (kind: "army" | "deep-slot", count: number) => ({
  kind,
  count,
  loadout: emptyTransferLoadout,
});

export function useTransferVerbFocus(confirming: boolean) {
  const verb = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirming.current && !confirming) verb.current?.focus({ preventScroll: true });
    wasConfirming.current = confirming;
  }, [confirming]);
  return verb;
}

export type TransferReview = {
  signature: string;
  sent: number;
  outcome: ReturnType<typeof troopTransferOutcome>;
};

type TransferRead = { source: TransferBody; target: TransferBody; most: number; armyLabel: string };

export function transferChange(
  reviewed: TransferReview["outcome"],
  fresh: TransferRead,
  sent: number,
  withdrawing: boolean,
) {
  if (fresh.source.count === 0)
    return words.transferTroops.noTroops(withdrawing ? words.transferTroops.slot : words.transferTroops.army, true);
  if (fresh.target.kind === "army" && fresh.target.count === 0)
    return words.transferTroops.noTroops(fresh.armyLabel, true);
  const previous = reviewed.expectation;
  const next = troopTransferOutcome(fresh.source, fresh.target, Math.min(sent, fresh.most)).expectation;
  if (!withdrawing && !previous.expected_source_ends && next.expected_source_ends)
    return words.transferTroops.sourceNowEnds(fresh.source.count);
  if (fresh.target.kind === "deep-slot" && previous.expected_target_empty !== next.expected_target_empty)
    return next.expected_target_empty ? words.transferTroops.slotNowEmpty : words.transferTroops.slotNowHeld;
  return words.transferTroops.changed;
}
