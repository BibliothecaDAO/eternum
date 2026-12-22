import "./deep-site.css";

import { AspectMark } from "@/ui/design-system/aspect-mark";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { type Price } from "@/ui/design-system/kit/price-faces";
import {
  AmountInput,
  HudAspectName,
  HudButton,
  HudConfirm,
  HudChip,
  HudPrice,
  HudNotice,
  HudSheet,
  HudWindowFoot,
} from "@/ui/design-system/kit/hud-elements";
import { AmountRange } from "../amount-range";
import { words, type TroopFigures } from "@/ui/design-system/kit/words";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import {
  aspectName,
  type AspectId,
  DEEP_BEASTS,
  type Troops,
  beastModel,
  deepSites,
  formatExact,
  formatShortDuration,
  frontierTroopName,
} from "@bibliothecadao/types";
import { beastMeaning, troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";

import { AttackStamina, FightArena } from "../sites/fight-side";
import { BeastMarkBadge, combatMarkOf } from "../sites/combat-mark";
import type { DeepSiteFight } from "../sites/site-card-plan";
import type { ArmyStaminaCosts } from "../deploy/troop-figures";
import { UnitDetailsTrigger, type UnitRelicBoost } from "../troops/unit-details-popover";

import { hasTransferLoadout, troopTransferOutcome, type TransferBody } from "@bibliothecadao/eternum";
import {
  activateFirst,
  deepTransferEnds,
  hasSlotLoadout,
  reinforceNotice,
  TransferLoadoutRow,
  transferRefusal,
  transferChange,
  type TransferReview,
  useTransferVerbFocus,
  handleTransferFailure,
  isTransferOutcomeRefusal,
  type TakeGuard,
} from "../troop-transfer-review";

import { DEEP_SITE_FACES } from "./deep-site-faces";
import { GuardSurvivorsRow } from "@/ui/features/military/battle/guard-survivors-row";

export interface DeepRates {
  tickSeconds: number;
  glory: number;
  height: number;
  essence: number;
  labor: number;
  bar: { perTick: number; charge: number; threshold: number } | null;
  baseDrain: number;
}

export type DeepSide = "own" | "ally" | "rival" | "held";

export interface DeepGarrisonSlot {
  slot: number;
  ownerName: string;
  aspectId: AspectId;
  side: DeepSide;
  troops: Pick<Troops, "category" | "tier">;
  oaths: number;
  relics: readonly UnitRelicBoost[];
  count: number;
  drain: number;
  cap: number;
  share: number;
  timeLeft: string;
}

export type DeepGuard =
  | { kind: "beast"; troops: number; category: Troops["category"] }
  | { kind: "open" }
  | {
      kind: "taken";
      ownerName: string;
      aspectId: AspectId;
      side: DeepSide;
      slots: readonly DeepGarrisonSlot[];
      mayAdd: boolean;
      alliesMayGuard: boolean;
      gloryWon: number | undefined;
    };

export type DeepBlock =
  | "pickArmy"
  | "otherDay"
  | "noTroops"
  | "noAdjacent"
  | "alreadyGuarding"
  | "slotsFull"
  | "ownerOnly"
  | "settling"
  | "syncing";

export type DeepTransfer = {
  most: number;
  slot: number;
  read: (slot: number) => {
    source: TransferBody;
    target: TransferBody;
    known: boolean;
    taken: boolean;
    waiting: boolean;
    most: number;
    lastGuard: boolean;
    armyLabel: string;
  };
  onSend: (
    amount: number,
    slot: number,
    expectation: ReturnType<typeof troopTransferOutcome>["expectation"],
  ) => Promise<string | null>;
  onSwear?: () => void;
  onRelics?: () => void;
};

export type DeepOrder =
  | {
      kind: "attack";
      verb: "attack" | "take";
      stamina?: number;
      guard?: TakeGuard;
      busy?: string;
      onAct: (guarding: boolean) => void;
    }
  | { kind: "short"; line: string }
  | {
      kind: "guard";
      reinforce: boolean;
      troops: Pick<Troops, "category" | "tier">;
      busy?: string;
      guard?: DeepTransfer;
      withdraw?: DeepTransfer;
    }
  | { kind: "move"; prices: readonly Price[]; onMove: () => void };

export interface DeepSiteProps {
  site: (typeof deepSites)[number]["key"];
  ring: number;
  rates: DeepRates | null;
  guard: DeepGuard;
  fight?: DeepSiteFight;
  figures?: TroopFigures;
  attackerStamina?: ArmyStaminaCosts;
  order: DeepOrder | DeepBlock;
  onClose: () => void;
}

type Taken = Extract<DeepGuard, { kind: "taken" }>;
type Picking = {
  kind: "guard" | "withdraw";
  slot: number;
  troops: Extract<DeepOrder, { kind: "guard" }>["troops"];
  transfer: DeepTransfer;
};

const SLOTS = nativeRuleConstants.DEEP_GUARD_SLOTS;
const FIGHT_SLOTS = Array.from({ length: SLOTS }, (_, index) => SLOTS - 1 - index);

const siteKind = (key: DeepSiteProps["site"]) => deepSites.find((each) => each.key === key)!;
const siteName = (key: DeepSiteProps["site"]) => siteKind(key).name;
const siteFamily = (key: DeepSiteProps["site"]) => siteKind(key).family;

export const DeepSiteView = ({
  site,
  ring,
  rates,
  guard,
  fight,
  figures,
  attackerStamina,
  order,
  onClose,
}: DeepSiteProps) => {
  const name = siteName(site);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [guarding, setGuarding] = useState(false);
  const orders = typeof order === "object" && order.kind === "guard" ? order : undefined;
  const pick = (want: Picking["kind"]) => {
    const chosen =
      want === "withdraw" ? (orders?.withdraw ? "withdraw" : "guard") : orders?.guard ? "guard" : "withdraw";
    const available = chosen === "withdraw" ? orders?.withdraw : orders?.guard;
    if (!available || !orders) return;
    setPicking({ kind: chosen, slot: available.slot, troops: orders.troops, transfer: available });
  };
  const paused = order === "syncing" || order === "settling";
  const activeTransfer =
    picking && !paused
      ? ((picking.kind === "withdraw" ? orders?.withdraw : orders?.guard) ?? picking.transfer)
      : undefined;
  const place = ring === 0 ? words.deep.tag.heart : words.deep.tag.ring(ring);
  return (
    <HudSheet
      label={name}
      title={<DeepTitle site={site} name={name} guard={guard} />}
      cue={<HudChip tone={ring === 0 ? "gold" : undefined}>{place}</HudChip>}
      onClose={onClose}
    >
      <div
        data-deep-site={site}
        data-deep-guard={guard.kind}
        data-deep-side={guard.kind === "taken" ? guard.side : "site"}
        className="deep-site"
      >
        <div className="deep-yield">
          {rates && <RateStrip rates={rates} guard={guard} />}
          <p className="deep-purpose">{DEEP_SITE_FACES[siteFamily(site)].purpose}</p>
        </div>
        {fight && (
          <FightPreview site={site} fight={fight} guard={guard} figures={figures} attackerStamina={attackerStamina} />
        )}
        <GuardRow
          site={site}
          guard={guard}
          rates={rates}
          figures={figures}
          orders={orders}
          onPick={orders ? pick : undefined}
        />
        {typeof order === "object" && order.kind === "attack" && order.guard && (
          <TakeGuardRow guard={order.guard} checked={guarding} onChange={setGuarding} />
        )}
        {picking && activeTransfer && (
          <TransferPicker
            key={`${picking.kind}:${picking.slot}`}
            picking={picking}
            transfer={activeTransfer}
            onCancel={() => setPicking(null)}
          />
        )}
        {rates && guard.kind === "taken" && (
          <p data-deep-day-end className="deep-day-end-warn">
            {words.deep.dayEndPoison} · <b>{words.deep.dayEndLost}</b>
          </p>
        )}
      </div>
      {(!picking || paused) && <OrderFoot order={order} guard={guard} site={site} guarding={guarding} onPick={pick} />}
      {typeof order === "object" && order.kind === "short" && <HudNotice tone="bad" line={order.line} />}
    </HudSheet>
  );
};

const DeepTitle = ({ site, name, guard }: { site: DeepSiteProps["site"]; name: string; guard: DeepGuard }) => (
  <span className="deep-title">
    <span className="deep-title__emblem">
      <Icon name={DEEP_SITE_FACES[siteFamily(site)].icon} size={24} />
    </span>
    <span className="deep-title__words">
      <span className="deep-title__name">{name}</span>
      {guard.kind === "taken" && (
        <span data-deep-holder data-side={guard.side} className="deep-title__holder">
          <AspectMark aspect={guard.aspectId} size={13} decorative />
          <span className="deep-title__side">{words.deep.side[guard.side]}</span>
          <span>
            ·{" "}
            <HudAspectName as="strong" aspect={guard.aspectId}>
              {guard.ownerName}
            </HudAspectName>{" "}
            · {aspectName(guard.aspectId)}
          </span>
        </span>
      )}
    </span>
  </span>
);

type Rate = { kind: "glory" | "height" | "essence" | "labor" | "bar"; amount: number };

const cadenceOf = (rates: DeepRates) => formatShortDuration(rates.tickSeconds);

const ratesOf = (rates: DeepRates): Rate[] =>
  (
    [
      { kind: "glory", amount: rates.glory },
      { kind: "essence", amount: rates.essence },
      { kind: "labor", amount: rates.labor },
      { kind: "height", amount: rates.height },
      { kind: "bar", amount: rates.bar?.perTick ?? 0 },
    ] as const
  ).filter((rate) => rate.amount > 0);

const RATE_ICONS = {
  glory: "crown",
  height: "hyperstructure",
  essence: "essence",
  labor: "labor",
  bar: "flame",
} as const satisfies Record<Rate["kind"], IconMeaning>;

const RateStrip = ({ rates, guard }: { rates: DeepRates; guard: DeepGuard }) => {
  const list = ratesOf(rates);
  return (
    <div data-deep-pay className="deep-rates">
      {list.map((rate, index) => (
        <Fragment key={rate.kind}>
          {index > 0 && (
            <span className="deep-rates__dot" aria-hidden="true">
              ·
            </span>
          )}
          <span data-rate={rate.kind} data-tip={words.deep.kinds[rate.kind]} className="deep-rate">
            <Icon name={RATE_ICONS[rate.kind]} size={15} />
            <b>{`+${formatExact(rate.amount)}`}</b>
            <i>{words.deep.perTick(cadenceOf(rates))}</i>
            {rate.kind === "bar" && rates.bar && <i>{`· ${words.deep.bar(rates.bar.charge, rates.bar.threshold)}`}</i>}
          </span>
        </Fragment>
      ))}
      {guard.kind === "taken" && <GloryWon rates={rates} guard={guard} />}
    </div>
  );
};

const viewerShare = (guard: Taken) =>
  guard.slots.filter((slot) => slot.side === "own").reduce((sum, slot) => sum + slot.share, 0);

const GloryWon = ({ rates, guard }: { rates: DeepRates; guard: Taken }) => {
  if (rates.glory <= 0 || guard.gloryWon === undefined) return null;
  if (guard.side !== "own" && guard.side !== "ally") return null;
  const share = viewerShare(guard);
  const tip =
    share > 0
      ? words.deep.gloryTip(Math.round(rates.glory * share) / 100, cadenceOf(rates), share)
      : words.deep.gloryIdleTip;
  return (
    <span data-deep-glory-won data-tip={tip} className="deep-glory-won">
      <Icon name="crown" size={13} />
      {words.deep.glory(guard.gloryWon)}
    </span>
  );
};

const inFightOrder = (slots: readonly DeepGarrisonSlot[]) => [...slots].sort((left, right) => right.slot - left.slot);

const matchesOwnArmy = (slot: DeepGarrisonSlot, troops: Pick<Troops, "category" | "tier">) =>
  slot.side === "own" && slot.troops.category === troops.category && slot.troops.tier === troops.tier;

const GuardRow = ({
  site,
  guard,
  rates,
  figures,
  orders,
  onPick,
}: {
  site: DeepSiteProps["site"];
  guard: DeepGuard;
  rates: DeepRates | null;
  figures: TroopFigures | undefined;
  orders: Extract<DeepOrder, { kind: "guard" }> | undefined;
  onPick: ((want: Picking["kind"]) => void) | undefined;
}) => {
  const held = guard.kind === "taken" ? inFightOrder(guard.slots) : [];
  const filled = guard.kind === "beast" ? 1 : held.length;
  const cue =
    guard.kind === "taken" && held.length === 0
      ? words.undefended
      : guard.kind === "taken" && guard.side === "rival"
        ? words.deep.slotOrder.seize
        : words.deep.slotOrder.cue;
  const heldBySlot = new Map(held.map((slot) => [slot.slot, slot]));
  const tileSlots = guard.kind === "taken" ? FIGHT_SLOTS : Array.from({ length: SLOTS - filled }, (_, index) => index);
  const hasOwnSlot = held.some((slot) => slot.side === "own");
  const canAdd = Boolean(orders?.guard && onPick && !hasOwnSlot);
  const showUndefended =
    guard.kind === "taken" && held.length === 0 && (guard.side === "own" || (guard.side === "ally" && guard.mayAdd));
  return (
    <div data-deep-guards className="deep-guards">
      <div className="deep-guards__head">
        <span>{words.deep.guardCount(filled, SLOTS)}</span>
        <span className="deep-guards__cue">{cue}</span>
      </div>
      <div className="deep-guards__row">
        {guard.kind === "beast" && <BeastTile site={site} guard={guard} figures={figures} />}
        {tileSlots.map((slotNumber) => {
          const slot = heldBySlot.get(slotNumber);
          if (!slot) {
            return (
              <EmptyTile
                key={slotNumber}
                guard={guard}
                hasOwnSlot={hasOwnSlot}
                onAdd={canAdd && slotNumber === orders?.guard?.slot ? () => onPick!("guard") : undefined}
              />
            );
          }
          const ownMatch = orders !== undefined && matchesOwnArmy(slot, orders.troops) && Boolean(onPick);
          return (
            <GuardTile
              key={slotNumber}
              slot={slot}
              first={slot === held[0]}
              rates={rates}
              figures={figures}
              onReinforce={ownMatch && orders?.guard ? () => onPick!("guard") : undefined}
              onWithdraw={ownMatch && orders?.withdraw ? () => onPick!("withdraw") : undefined}
            />
          );
        })}
      </div>
      {showUndefended && (
        <p data-deep-undefended className="deep-guards__undefended">
          {words.deep.undefendedLine}
        </p>
      )}
    </div>
  );
};

const Tile = ({
  onPress,
  tip,
  className,
  children,
  ...data
}: {
  onPress: (() => void) | undefined;
  tip: string;
  className: string;
  children: ReactNode;
} & Record<`data-${string}`, string | number | boolean | undefined>) =>
  onPress ? (
    <button
      type="button"
      data-tip={tip}
      aria-label={tip}
      className={cn("ui-pick", className)}
      onClick={onPress}
      {...data}
    >
      {children}
    </button>
  ) : (
    <span role="img" data-tip={tip} aria-label={tip} className={className} {...data}>
      {children}
    </span>
  );

const BeastTile = ({
  site,
  guard,
  figures,
}: {
  site: DeepSiteProps["site"];
  guard: Extract<DeepGuard, { kind: "beast" }>;
  figures: TroopFigures | undefined;
}) => {
  const art = beastMeaning(beastModel(DEEP_BEASTS[siteFamily(site)]));
  return (
    <Tile
      onPress={undefined}
      tip={words.deep.beastTip(DEEP_BEASTS[siteFamily(site)].name, combatMarkOf(guard.category).label)}
      className="deep-tile"
      data-deep-beast=""
      data-first=""
    >
      <span className="deep-tile__first">{words.deep.slotOrder.first}</span>
      <UnitDetailsTrigger
        openOnClick
        subject={{
          role: "deepBeast",
          name: DEEP_BEASTS[siteFamily(site)].name,
          art,
          category: guard.category,
          strength: guard.troops,
          figures,
        }}
      >
        <span className="deep-tile__portrait">
          <Icon name={art} size={32} className="size-full" />
          <BeastMarkBadge category={guard.category} />
        </span>
      </UnitDetailsTrigger>
      <b className="deep-tile__count">{formatExact(guard.troops)}</b>
      <span className="deep-tile__owner">{DEEP_BEASTS[siteFamily(site)].name}</span>
    </Tile>
  );
};

const GuardTile = ({
  slot,
  first,
  rates,
  figures,
  onReinforce,
  onWithdraw,
}: {
  slot: DeepGarrisonSlot;
  first: boolean;
  rates: DeepRates | null;
  figures: TroopFigures | undefined;
  onReinforce: (() => void) | undefined;
  onWithdraw: (() => void) | undefined;
}) => {
  const ownerName = slot.side === "own" ? words.you : slot.ownerName;
  const cadence = rates ? cadenceOf(rates) : "";
  const drain = rates ? words.deep.slotDrain(slot.drain, cadence) : undefined;
  const gloryRate = rates && rates.glory > 0 && slot.share > 0 ? Math.round(rates.glory * slot.share) / 100 : undefined;
  const art = troopMeaning(slot.troops);
  const troopName = frontierTroopName(slot.troops.category) ?? ownerName;
  const role = slot.side === "own" ? "ownGuard" : slot.side === "ally" ? "allyGuard" : "enemyGuard";
  const actions =
    onReinforce || onWithdraw
      ? (close: () => void) => (
          <>
            {onReinforce && (
              <HudButton
                kind="primary"
                size="sm"
                icon="defend"
                onClick={() => {
                  close();
                  onReinforce();
                }}
              >
                {words.deep.reinforceShort}
              </HudButton>
            )}
            {onWithdraw && (
              <HudButton
                kind="secondary"
                size="sm"
                icon="exit"
                onClick={() => {
                  close();
                  onWithdraw();
                }}
              >
                {words.deep.withdraw}
              </HudButton>
            )}
          </>
        )
      : undefined;
  return (
    <UnitDetailsTrigger
      openOnClick
      className="deep-tile-trigger"
      subject={{
        role,
        name: slot.side === "own" ? troopName : ownerName,
        art,
        category: slot.troops.category,
        strength: slot.count,
        cap: slot.cap,
        figures,
        oaths: slot.oaths,
        relics: slot.relics,
        occupiedOwnSlot: slot.side === "own",
        deepPoison: rates && drain ? { base: rates.baseDrain, rate: drain } : undefined,
        share: words.deep.slotShare(slot.share, gloryRate, cadence),
        timeLeft: slot.timeLeft,
        actions,
      }}
    >
      <span
        data-guard-slot={slot.slot}
        data-share={slot.share}
        data-side={slot.side}
        data-first={first || undefined}
        className="ui-pick deep-tile"
      >
        {first && <span className="deep-tile__first">{words.deep.slotOrder.first}</span>}
        <span className="deep-tile__portrait">
          <Icon name={art} size={32} className="size-full" />
          <BeastMarkBadge category={slot.troops.category} />
        </span>
        <b data-slot-count className="deep-tile__count">
          {formatExact(slot.count)}
        </b>
        <HudAspectName aspect={slot.aspectId} className="deep-tile__owner">
          {ownerName}
        </HudAspectName>
        {drain && <span className="deep-tile__drain">{drain}</span>}
        {onReinforce && <span className="deep-tile__action">{words.deep.reinforceShort}</span>}
      </span>
    </UnitDetailsTrigger>
  );
};

const emptyTip = (guard: DeepGuard) =>
  guard.kind !== "taken"
    ? words.slotEmpty
    : !guard.mayAdd
      ? words.deep.ownerOnly
      : guard.alliesMayGuard
        ? words.deep.openSlotTip(aspectName(guard.aspectId))
        : words.deep.openOwnerSlotTip;

const EmptyTile = ({
  guard,
  hasOwnSlot,
  onAdd,
}: {
  guard: DeepGuard;
  hasOwnSlot: boolean;
  onAdd: (() => void) | undefined;
}) => {
  if (guard.kind === "taken" && hasOwnSlot) {
    return (
      <button
        type="button"
        disabled
        data-tip={words.deep.oneSlotPerPlayer}
        aria-label={`${words.slotAdd} · ${words.deep.oneSlotPerPlayer}`}
        className="deep-tile"
        data-empty="disabled"
      >
        <Icon name="plus" size={14} />
        <span className="deep-tile__empty">{words.slotAdd}</span>
      </button>
    );
  }
  return (
    <Tile onPress={onAdd} tip={emptyTip(guard)} className="deep-tile" data-empty={onAdd ? "add" : "empty"}>
      {onAdd && <Icon name="plus" size={14} />}
      <span className="deep-tile__empty">{onAdd ? words.slotAdd : words.slotEmpty}</span>
    </Tile>
  );
};

const FightPreview = ({
  site,
  fight,
  guard,
  figures,
  attackerStamina,
}: {
  site: DeepSiteProps["site"];
  fight: DeepSiteFight;
  guard: DeepGuard;
  figures: TroopFigures | undefined;
  attackerStamina: ArmyStaminaCosts | undefined;
}) => {
  const result = fight.result && !("refused" in fight.result) ? fight.result : undefined;
  const front = guard.kind === "taken" ? inFightOrder(guard.slots)[0] : undefined;
  const attackerArt = troopMeaning(fight.attackerTroops);
  const defenderLabel =
    guard.kind === "beast" ? DEEP_BEASTS[siteFamily(site)].name : (front?.ownerName ?? siteName(site));
  const defenderArt =
    guard.kind === "beast"
      ? beastMeaning(beastModel(DEEP_BEASTS[siteFamily(site)]))
      : troopMeaning(fight.defenderTroops);
  const defenderCategory = guard.kind === "beast" ? guard.category : fight.defenderTroops.category;
  const cornerBadge =
    guard.kind === "taken" ? (
      <span className="deep-fight__aspect" aria-hidden="true">
        <AspectMark aspect={guard.aspectId} size={14} decorative />
      </span>
    ) : undefined;
  return (
    <FightArena
      ours={{
        label: words.army,
        mark: <Icon name={attackerArt} size={96} className="size-full" />,
        before: fight.army,
        kept: result && fight.army - result.troopsLost,
        combatCategory: fight.attackerTroops.category,
        details: {
          role: "player",
          name: frontierTroopName(fight.attackerTroops.category) ?? words.army,
          art: attackerArt,
          category: fight.attackerTroops.category,
          strength: fight.army,
          figures,
          staminaCosts: attackerStamina,
        },
      }}
      theirs={{
        label: defenderLabel,
        mark: <Icon name={defenderArt} size={96} className="size-full" />,
        before: fight.defender,
        kept: result?.guardLeft,
        combatCategory: defenderCategory,
        beastMark: guard.kind === "beast",
        cornerBadge,
        details: {
          role: guard.kind === "beast" ? "deepBeast" : "enemyGuard",
          name: defenderLabel,
          art: defenderArt,
          category: defenderCategory,
          strength: fight.defender,
          figures,
          vsCategory: fight.attackerTroops.category,
        },
      }}
    />
  );
};

const TransferPicker = ({
  picking,
  transfer,
  onCancel,
}: {
  picking: Picking;
  transfer: DeepTransfer;
  onCancel: () => void;
}) => {
  const [amount, setAmount] = useState(() => (transfer.most > 0 ? 1 : 0));
  const [confirmation, setConfirmation] = useState<TransferReview | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const withdrawing = picking.kind === "withdraw";
  const state = transfer.read(picking.slot);
  const { source, target, most, waiting, lastGuard, known, taken, armyLabel } = state;
  const sent = Math.min(most, amount);
  const outcome = troopTransferOutcome(source, target, sent);
  const reinforce = !withdrawing && !outcome.expectation.expected_target_empty;
  const sourceEnds = outcome.expectation.expected_source_ends;
  const ends = deepTransferEnds(outcome.ends);
  const signature = (value: ReturnType<DeepTransfer["read"]>) =>
    JSON.stringify({ sent, ...value }, (key, entry) => (key === "secondsLeft" ? undefined : entry));
  const review = signature(state);
  const confirming = confirmation !== null && (confirmation.signature === review || sending);
  const verbRef = useTransferVerbFocus(confirming);
  const noTroops =
    source.count === 0
      ? withdrawing
        ? words.transferTroops.slot
        : words.transferTroops.army
      : withdrawing && target.count === 0
        ? armyLabel
        : null;
  const troop = frontierTroopName(picking.troops.category);
  const label = withdrawing
    ? words.deep.withdraw
    : reinforce
      ? words.deep.reinforceWith(troop)
      : words.deep.guardWith(troop);
  const verb = withdrawing
    ? words.deep.withdrawAmount(sent)
    : reinforce
      ? words.deep.reinforceAmount(sent)
      : words.deep.guardAmount(sent);
  const question = withdrawing
    ? words.deep.withdrawQuestion(sent)
    : reinforce
      ? words.deep.reinforceQuestion(sent)
      : words.deep.guardQuestion(sent);
  const lead = sourceEnds
    ? withdrawing
      ? lastGuard
        ? words.deep.lastSlotEmpties
        : words.deep.slotEmpties
      : words.deep.armyEnds
    : undefined;

  const reinforceLine = reinforce && sourceEnds ? reinforceNotice(target.loadout, ends, lastGuard) : null;
  const guardRelics = !withdrawing && !reinforce && sourceEnds ? activateFirst(source.loadout) : undefined;
  const guardNotice =
    !withdrawing && !reinforce
      ? sourceEnds
        ? guardRelics
        : hasSlotLoadout(source.loadout)
          ? words.deep.onlyTroops
          : undefined
      : undefined;
  useEffect(() => {
    body.current?.scrollIntoView?.({ block: "nearest" });
  }, [review, confirming, refusal]);
  useEffect(() => {
    if (amount > most) setAmount(most);
    if (confirmation !== null && confirmation.signature !== review && !sending) {
      setConfirmation(null);
      setRefusal(transferChange(confirmation.outcome, state, confirmation.sent, withdrawing));
    }
  }, [amount, confirmation, most, review, sending, state, withdrawing]);
  const choose = (next: number) => {
    setAmount(next);
    setRefusal(null);
  };
  const press = async () => {
    if (!known || sending || waiting || sent <= 0 || noTroops) return;
    const fresh = transfer.read(picking.slot);
    if (fresh.most < sent || !fresh.known || signature(fresh) !== review) {
      setRefusal(transferChange(outcome, fresh, sent, withdrawing));
      setConfirmation(null);
      return;
    }
    if (hasTransferLoadout(ends) && !confirming) {
      setConfirmation({ signature: review, outcome, sent });
      return;
    }
    setSending(true);
    try {
      if ((await transfer.onSend(sent, picking.slot, outcome.expectation)) !== null) onCancel();
    } catch (error) {
      setConfirmation(null);
      const notice = isTransferOutcomeRefusal(error)
        ? transferRefusal(error, sent, withdrawing, withdrawing ? armyLabel : undefined)
        : undefined;
      const latest = notice ? transfer.read(picking.slot) : undefined;
      setRefusal(
        latest && signature(latest) !== review ? transferChange(outcome, latest, sent, withdrawing) : (notice ?? null),
      );
      if (!notice) handleTransferFailure(error, words.deep.orderFailed, onCancel);
    } finally {
      setSending(false);
    }
  };
  const unavailable = taken
    ? words.deep.slotTaken
    : noTroops && words.transferTroops.noTroops(noTroops, refusal !== null);
  if (unavailable && !sending)
    return (
      <>
        <HudNotice tone="warn" line={unavailable} />
        <HudWindowFoot>
          <HudButton kind="quiet" onClick={onCancel}>
            {taken ? words.cancel : words.close}
          </HudButton>
        </HudWindowFoot>
      </>
    );
  if (confirming)
    return (
      <div ref={body}>
        <HudConfirm
          tone="bad"
          question={question}
          verb={verb}
          busy={sending ? words.transferTroops.sending : undefined}
          onConfirm={press}
          onCancel={() => setConfirmation(null)}
        >
          {withdrawing && lastGuard && <span>{words.deep.lastSlotEmpties}</span>}
          <TransferLoadoutRow tone="bad" loadout={ends} />
          {reinforceLine && <HudNotice {...reinforceLine} />}
        </HudConfirm>
      </div>
    );
  return (
    <div ref={body} data-deep-transfer={picking.kind} className="deep-transfer">
      {refusal && <HudNotice tone="warn" line={refusal} />}
      {!known && <HudNotice tone="warn" line={words.transferTroops.waiting} />}
      {waiting ? (
        <HudNotice
          tone="warn"
          line={withdrawing ? words.transferTroops.oathReady : words.deep.oathReadyGuard}
          fix={transfer.onSwear ? { label: words.oathPick.title, onClick: transfer.onSwear } : undefined}
        />
      ) : (
        <>
          <div className="deep-transfer__row">
            <AmountInput label={label} value={sent} max={most} onChange={choose} />
            <span className="flex-1">
              <AmountRange
                label={label}
                icon={troopMeaning(picking.troops)}
                value={sent}
                max={most}
                onChange={choose}
              />
            </span>
          </div>
          {lead && <span>{lead}</span>}
          <TransferLoadoutRow tone="good" loadout={outcome.enters} />
          <TransferLoadoutRow tone="bad" loadout={ends} />
          {reinforceLine && <HudNotice {...reinforceLine} />}
          {guardNotice && (
            <HudNotice
              tone="warn"
              line={guardNotice}
              fix={
                guardRelics && transfer.onRelics ? { label: words.relic.title, onClick: transfer.onRelics } : undefined
              }
            />
          )}
        </>
      )}
      <HudWindowFoot>
        <HudButton kind="quiet" onClick={onCancel}>
          {words.cancel}
        </HudButton>
        <HudButton
          ref={verbRef}
          kind="primary"
          icon={withdrawing ? "exit" : "defend"}
          disabled={!known || waiting || sent <= 0}
          busy={sending ? words.transferTroops.sending : undefined}
          onClick={press}
        >
          {verb}
        </HudButton>
      </HudWindowFoot>
    </div>
  );
};

const TakeGuardRow = ({
  guard,
  checked,
  onChange,
}: {
  guard: TakeGuard;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <>
    <GuardSurvivorsRow count={guard.count} checked={checked} onChange={onChange} />
    {checked && (
      <div data-take-guard-loadout className="flex flex-col gap-1.5 pt-1.5">
        <TransferLoadoutRow tone="good" loadout={guard.enters} />
        <TransferLoadoutRow tone="bad" loadout={guard.ends} />
        {guard.notice && <HudNotice tone="warn" line={guard.notice} />}
      </div>
    )}
  </>
);

const guardWord = (order: Extract<DeepOrder, { kind: "guard" }>, guard: DeepGuard, phone: boolean) => {
  const troop = frontierTroopName(order.troops.category);
  if (order.reinforce) return phone ? words.deep.reinforceShort : words.deep.reinforceWith(troop);
  if (guard.kind === "taken" && guard.slots.length === 0) return words.deep.addGuard;
  return phone ? words.deep.guardShort : words.deep.guardWith(troop);
};

const frontName = (site: DeepSiteProps["site"], guard: DeepGuard) =>
  guard.kind === "beast"
    ? DEEP_BEASTS[siteFamily(site)].name
    : guard.kind === "taken"
      ? inFightOrder(guard.slots)[0]?.ownerName
      : undefined;

const OrderFoot = ({
  order,
  guard,
  site,
  guarding,
  onPick,
}: {
  order: DeepOrder | DeepBlock;
  guard: DeepGuard;
  site: DeepSiteProps["site"];
  guarding: boolean;
  onPick: (want: Picking["kind"]) => void;
}) => {
  const phone = useHudLayout() !== "desktop";
  if (typeof order === "string")
    return <HudWindowFoot note={order === "slotsFull" ? words.deep.slotsFull(SLOTS) : words.deep[order]} />;
  const footPrices = order.kind === "move" ? order.prices : undefined;
  const front = frontName(site, guard);
  const attackWord =
    order.kind === "attack" && order.verb === "take"
      ? words.deep.take
      : front && !phone
        ? words.deep.attackOf(front)
        : words.deep.attack;
  return (
    <HudWindowFoot note={footPrices ? <HudPrice prices={footPrices} /> : undefined}>
      {order.kind === "guard" && (
        <span data-deep-foot className="deep-foot__btns">
          {order.guard && (
            <HudButton kind="primary" icon="defend" busy={order.busy} onClick={() => onPick("guard")}>
              {guardWord(order, guard, phone)}
            </HudButton>
          )}
          {order.withdraw && (
            <HudButton kind="secondary" icon="exit" onClick={() => onPick("withdraw")}>
              {words.deep.withdraw}
            </HudButton>
          )}
        </span>
      )}
      {order.kind === "attack" && (
        <span data-deep-foot className="deep-foot__btns">
          <HudButton
            kind="primary"
            icon="attack"
            aria-label={order.busy ? undefined : attackWord}
            busy={order.busy}
            onClick={() => order.onAct(guarding)}
          >
            {attackWord}
            {order.stamina !== undefined && order.stamina > 0 && <AttackStamina stamina={order.stamina} />}
          </HudButton>
        </span>
      )}
      {order.kind === "short" && (
        <span data-deep-foot className="deep-foot__btns">
          <HudButton kind="primary" icon="attack" disabled>
            {attackWord}
          </HudButton>
        </span>
      )}
      {order.kind === "move" && (
        <HudButton kind="primary" icon="move" onClick={order.onMove}>
          {words.move}
        </HudButton>
      )}
    </HudWindowFoot>
  );
};
