import { hasTransferLoadout, troopTransferOutcome, type TransferLoadout } from "@bibliothecadao/eternum";
import { frontierTroopName } from "@bibliothecadao/types";
import { useEffect, useState } from "react";
import { words } from "@/ui/design-system/kit/words";

import {
  activateFirst,
  deepTransferEnds,
  handleTransferFailure,
  hasSlotLoadout,
  isTransferOutcomeRefusal,
  reinforceNotice,
  transferChange,
  transferRefusal,
  type TransferReview,
} from "../troop-transfer-review";
import type { DeepOrder, DeepTransfer } from "./deep-site-props";

type GuardOrder = Extract<DeepOrder, { kind: "guard" }>;
export type DeepWant = "guard" | "withdraw";
interface Picking {
  want: DeepWant;
  slot: number;
  troops: GuardOrder["troops"];
  transfer: DeepTransfer;
}
interface Told {
  line: string;
  warns: boolean;
  fix?: { label: string; press: () => void };
}

export type DeepTransferView =
  | { kind: "unavailable"; line: string; leaveWord: string; leave: () => void }
  | {
      kind: "open";
      want: DeepWant;
      takenFrom: number | undefined;
      notices: readonly string[];
      oathFirst: { line: string; swear: () => void } | undefined;
      amount: { label: string; sent: number; most: number; choose: (count: number) => void };
      lead: string | undefined;
      enters: TransferLoadout;
      ends: TransferLoadout;
      told: readonly Told[];
      verb: string;
      valid: boolean;
      sending: boolean;
      send: () => void;
      asking: { question: string; lines: readonly string[]; keep: () => void } | undefined;
      hasAsked: boolean;
      leave: () => void;
    };

const NOTHING_CHOSEN = { amount: 0, confirmation: null, refusal: null, sending: false, hasAsked: false } as const;
interface Choice {
  amount: number;
  confirmation: TransferReview | null;
  refusal: string | null;
  sending: boolean;
  hasAsked: boolean;
}

export const useDeepTransfer = (
  orders: GuardOrder | undefined,
  paused: boolean,
): { picked: DeepTransferView | undefined; pick: (want: DeepWant) => void } => {
  const [picking, setPicking] = useState<Picking | null>(null);
  const [choice, setChoice] = useState<Choice>(NOTHING_CHOSEN);
  const change = (next: Partial<Choice>) => setChoice((held) => ({ ...held, ...next }));
  const transfer = picking && !paused ? (orders?.[picking.want] ?? picking.transfer) : undefined;
  const plan = picking && transfer ? planOf(picking, transfer, choice) : undefined;

  const outdated = plan && outdatedBy(plan, choice);
  useEffect(() => {
    if (outdated) change(outdated);
  });

  const pick = (want: DeepWant) => {
    const chosen = orders?.[want] ? want : want === "guard" ? "withdraw" : "guard";
    const available = orders?.[chosen];
    if (!orders || !available) return;
    setPicking({ want: chosen, slot: available.slot, troops: orders.troops, transfer: available });
    setChoice({ ...NOTHING_CHOSEN, amount: available.most > 0 ? 1 : 0 });
  };
  const leave = () => setPicking(null);
  if (!picking || !transfer || !plan) return { picked: undefined, pick };
  const send = () => void sendTransfer({ picking, transfer, plan, choice, change, leave });
  return { picked: viewOf({ picking, transfer, plan, choice, change, send, leave }), pick };
};

const planOf = ({ want, slot }: Picking, transfer: DeepTransfer, { amount, confirmation, sending }: Choice) => {
  const state = transfer.read(slot);
  const isWithdrawing = want === "withdraw";
  const sent = Math.min(state.most, amount);
  const outcome = troopTransferOutcome(state.source, state.target, sent);
  const review = signatureOf(state, sent);
  return {
    state,
    most: state.most,
    isWithdrawing,
    sent,
    outcome,
    ends: deepTransferEnds(outcome.ends),
    review,
    isReinforcing: !isWithdrawing && !outcome.expectation.expected_target_empty,
    isConfirming: confirmation !== null && (confirmation.signature === review || sending),
    noTroops: emptyBody(state, isWithdrawing),
  };
};

type Plan = ReturnType<typeof planOf>;

const outdatedBy = (
  { most, state, review, isWithdrawing }: Plan,
  { amount, confirmation, sending }: Choice,
): Partial<Choice> | undefined => {
  if (amount > most) return { amount: most };
  if (confirmation === null || confirmation.signature === review || sending) return undefined;
  return {
    confirmation: null,
    refusal: transferChange(confirmation.outcome, state, confirmation.sent, isWithdrawing, words.deep.transfer),
  };
};

interface Transferring {
  picking: Picking;
  transfer: DeepTransfer;
  plan: Plan;
  choice: Choice;
  change: (next: Partial<Choice>) => void;
  leave: () => void;
}

const signatureOf = (state: ReturnType<DeepTransfer["read"]>, sent: number): string =>
  JSON.stringify({ sent, ...state }, (key, entry) => (key === "secondsLeft" ? undefined : entry));

const emptyBody = (
  { source, target, armyLabel }: ReturnType<DeepTransfer["read"]>,
  isWithdrawing: boolean,
): string | null => {
  if (source.count === 0) return isWithdrawing ? words.deep.transfer.slot : words.transferTroops.army;
  return isWithdrawing && target.count === 0 ? armyLabel : null;
};

const sendTransfer = async ({ picking, transfer, plan, choice, change, leave }: Transferring) => {
  const { state, sent, outcome, review, ends, isWithdrawing, isConfirming, noTroops } = plan;
  if (!state.known || choice.sending || state.waiting || sent <= 0 || noTroops) return;
  const fresh = transfer.read(picking.slot);
  if (fresh.most < sent || !fresh.known || signatureOf(fresh, sent) !== review) {
    change({ confirmation: null, refusal: transferChange(outcome, fresh, sent, isWithdrawing, words.deep.transfer) });
    return;
  }
  if (hasTransferLoadout(ends) && !isConfirming) {
    change({ confirmation: { signature: review, outcome, sent }, hasAsked: true });
    return;
  }
  change({ sending: true });
  try {
    if ((await transfer.onSend(sent, picking.slot, outcome.expectation)) !== null) leave();
  } catch (error) {
    const notice = isTransferOutcomeRefusal(error)
      ? transferRefusal(error, sent, isWithdrawing, words.deep.transfer, isWithdrawing ? state.armyLabel : undefined)
      : undefined;
    const latest = notice ? transfer.read(picking.slot) : undefined;
    change({
      confirmation: null,
      refusal:
        latest && signatureOf(latest, sent) !== review
          ? transferChange(outcome, latest, sent, isWithdrawing, words.deep.transfer)
          : (notice ?? null),
    });
    if (!notice) handleTransferFailure(error, words.deep.orderFailed, words.deep.transfer.noAnswer, leave);
  } finally {
    change({ sending: false });
  }
};

const viewOf = ({
  picking,
  transfer,
  plan,
  choice,
  change,
  send,
  leave,
}: Transferring & { send: () => void }): DeepTransferView => {
  const { state, sent, most, ends, outcome, isWithdrawing, isConfirming, noTroops } = plan;
  const { refusal, sending, hasAsked } = choice;
  if (!sending && state.taken)
    return { kind: "unavailable", line: words.deep.slotTaken, leaveWord: words.cancel, leave };
  if (!sending && noTroops)
    return {
      kind: "unavailable",
      line: words.deep.transfer.noTroops(noTroops, refusal !== null),
      leaveWord: words.close,
      leave,
    };
  const said = wordsOf(picking, plan);
  const reinforceLine = reinforceTold(plan);
  const isLastWithdrawn = isWithdrawing && state.lastGuard;
  return {
    kind: "open",
    want: picking.want,
    takenFrom: isWithdrawing ? picking.slot : undefined,
    notices: [refusal, state.known ? null : words.transferTroops.waiting].filter((line) => line !== null),
    oathFirst: state.waiting ? oathFirst(transfer, isWithdrawing) : undefined,
    amount: { label: said.label, sent, most, choose: (amount) => change({ amount, refusal: null }) },
    lead: leadOf(plan),
    enters: outcome.enters,
    ends,
    told: [reinforceLine, guardTold(plan, transfer)].filter((line) => line !== undefined),
    verb: said.verb,
    valid: state.known && !state.waiting && sent > 0,
    sending,
    send,
    asking: isConfirming
      ? {
          question: said.question,
          lines: isLastWithdrawn ? [words.deep.lastSlotEmpties] : [],
          keep: () => change({ confirmation: null }),
        }
      : undefined,
    hasAsked,
    leave,
  };
};

const wordsOf = ({ troops }: Picking, { sent, isWithdrawing, isReinforcing }: Plan) => {
  const troop = frontierTroopName(troops.category);
  const { deep } = words;
  if (isWithdrawing)
    return { label: deep.withdraw, verb: deep.withdrawAmount(sent), question: deep.withdrawQuestion(sent) };
  if (isReinforcing)
    return {
      label: deep.reinforceWith(troop),
      verb: deep.reinforceAmount(sent),
      question: deep.reinforceQuestion(sent),
    };
  return { label: deep.guardWith(troop), verb: deep.guardAmount(sent), question: deep.guardQuestion(sent) };
};

const leadOf = ({ outcome, isWithdrawing, state }: Plan): string | undefined => {
  if (!outcome.expectation.expected_source_ends) return undefined;
  if (!isWithdrawing) return words.deep.armyEnds;
  return state.lastGuard ? words.deep.lastSlotEmpties : words.deep.slotEmpties;
};

const oathFirst = ({ onSwear }: DeepTransfer, isWithdrawing: boolean) => ({
  line: isWithdrawing ? words.transferTroops.oathReady : words.deep.oathReadyGuard,
  swear: onSwear,
});

const reinforceTold = ({ isReinforcing, outcome, state, ends }: Plan): Told | undefined => {
  if (!isReinforcing || !outcome.expectation.expected_source_ends) return undefined;
  const notice = reinforceNotice(state.target.loadout, ends, state.lastGuard);
  return notice ? { line: notice.line, warns: notice.tone === "warn" } : undefined;
};

const guardTold = (
  { isWithdrawing, isReinforcing, outcome, state }: Plan,
  { onRelics }: DeepTransfer,
): Told | undefined => {
  if (isWithdrawing || isReinforcing) return undefined;
  if (!outcome.expectation.expected_source_ends)
    return hasSlotLoadout(state.source.loadout) ? { line: words.deep.onlyTroops, warns: true } : undefined;
  const line = activateFirst(state.source.loadout);
  return line === undefined
    ? undefined
    : { line, warns: true, fix: onRelics && { label: words.relic.title, press: onRelics } };
};
