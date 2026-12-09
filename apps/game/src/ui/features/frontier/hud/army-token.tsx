import "./army-token.css";

import {
  formatAmount,
  formatDuration,
  formatShortDuration,
  layerName,
  RESOURCE_PRECISION,
  tierNumeral,
} from "@bibliothecadao/types";
import { Icon as SemanticIcon, type IconMeaning } from "@/ui/design-system/icon";
import { cn } from "@/ui/design-system/atoms/lib/utils";

import { HudMeter, HudStamina, type StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { words as wordTable, type Rank } from "@/ui/design-system/kit/words";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { nativeOathConstants, type DeepArmyLife } from "@bibliothecadao/eternum/game-client";

import { useState, type ReactNode } from "react";

import { reachMark } from "../depth-art";

const TOKEN_FRAME = "relative flex w-14 min-w-0 flex-col items-center justify-start gap-1 rounded-xl py-1";

/** A token's portrait: the painting in its ring, as every token draws it. */
const Portrait = ({ art }: { art: IconMeaning | undefined }) => (
  <span className="block size-full overflow-hidden rounded-full border-2 border-hud-line-strong bg-hud-surface">
    {art && <SemanticIcon name={art} alt="" className="size-full object-cover" />}
  </span>
);

/**
 * A site's guard drawn as an army's token is (owner, 28 October 2026: "the 386 number for the troll should maybe be
 * shown like for the army"): its portrait, and its strength under it, where the card does not say it already.
 */
export const GuardToken = ({
  label,
  art,
  troops,
  tip,
  mark,
}: {
  label: string;
  art: IconMeaning;
  mark?: ReactNode;
  /** Its strength; none where the card says it elsewhere (beside the army's, in the fight). */
  troops?: number;
  tip?: string;
}) => (
  <div
    role="img"
    aria-label={troops === undefined ? label : `${label} ${formatAmount(troops)}`}
    data-tip={tip}
    className={cn(TOKEN_FRAME, "border border-hud-line bg-hud-surface")}
  >
    <span className="relative size-10 shrink-0">
      <Portrait art={art} />
      {mark}
    </span>
    {troops !== undefined && (
      <span className="text-hud-body leading-none text-hud-ink tabular-nums">{formatAmount(troops)}</span>
    )}
  </div>
);

export const EtherealMark = ({ layer, at = "corner" }: { layer: EtherealLayer | undefined; at?: "corner" | "side" }) =>
  layer === undefined ? null : (
    <span
      role="img"
      aria-label={layerName(layer)}
      data-tip={layerName(layer)}
      className={cn(
        "absolute flex size-5 items-center justify-center rounded-full border border-hud-line-strong bg-hud-dark leading-none",
        at === "corner" ? "-bottom-1.5 -left-1.5" : "-left-2 -top-1.5",
      )}
    >
      <SemanticIcon name={reachMark(layer)} size={14} />
    </span>
  );

export const OathWaitingBadge = () => (
  <span role="img" aria-label={wordTable.oathWaiting} data-tip={wordTable.oathWaiting} className="army-oath-badge">
    <SemanticIcon name="shrine" size={22} />
  </span>
);

export const ArmyToken = ({
  label,
  number,
  art,
  stamina,
  troops,
  drain,
  ethereal,
  selected,
  oathWaiting = false,
  flyTarget,
  onPick,
}: {
  label: string;
  /** What its Deep site costs it: its troops fall each tick. None while it holds none. */
  drain?: DeepArmyLife;
  /** The army's number among its realm's; absent where a token stands for no numbered army. */
  number?: number;
  /** The Ethereal layer it stands in; none on the surface. */
  ethereal?: EtherealLayer;
  art: IconMeaning | undefined;
  stamina: StaminaBar | undefined;
  troops: number | undefined;
  selected: boolean;
  oathWaiting?: boolean;
  /** Where a gain flies into the portrait. */
  flyTarget?: string;
  /** Absent on a visit: the token is shown, never picked. */
  onPick?: () => void;
}) => {
  const body = (
    <>
      {oathWaiting && <OathWaitingBadge />}
      <span data-fly-target={flyTarget} className="relative size-10 shrink-0">
        <Portrait art={art} />
        {number !== undefined && (
          <span className="absolute -right-2 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border border-hud-line-strong bg-hud-dark px-1 text-hud-strong leading-none text-hud-ink tabular-nums">
            {number}
          </span>
        )}
        <EtherealMark layer={ethereal} at="side" />
      </span>
      <TokenStamina stamina={stamina} />
      <span
        role="img"
        aria-label={`${wordTable.troops} ${formatAmount(troops)}`}
        className="text-hud-body leading-none text-hud-ink tabular-nums"
      >
        {formatAmount(troops)}
      </span>
      {drain && <DeepDrain drain={drain} />}
    </>
  );
  return onPick ? (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      data-oath-waiting={oathWaiting || undefined}
      onClick={onPick}
      className={cn("ui-pick", TOKEN_LOOK)}
    >
      {body}
    </button>
  ) : (
    <div role="group" aria-label={label} data-selected={selected || undefined} className={cn("ui-pick", TOKEN_LOOK)}>
      {body}
    </div>
  );
};

/** A token's frame, an army's and an open slot's alike; the picked one wears the kit's chosen look (ui-pick). */
const TOKEN_LOOK = cn(TOKEN_FRAME, "border border-hud-line bg-hud-surface");

/**
 * An open army slot: a plus in a dashed ring that opens Deploy, and under it the stamina the slot starts its army on,
 * in the same segments an army's token carries, said in words when asked. The first one pulses while no army is out.
 */
export const OpenSlot = ({
  label,
  pulse,
  filling,
  tip,
  bar,
  selected,
  onDeploy,
}: {
  label: string;
  pulse: boolean;
  /** Where the slot is one to pick (Deploy's), whether it is the one Deploy fills, picked as an army's token is. */
  selected?: boolean;
  /** An army is on its way into this slot, by the word that says so: the slot cannot be pressed until it is known. */
  filling?: string;
  tip?: string;
  bar?: StaminaBar;
  onDeploy: () => void;
}) => (
  <button
    type="button"
    aria-label={filling ?? label}
    aria-busy={filling !== undefined}
    aria-pressed={selected}
    disabled={filling !== undefined}
    data-tip={filling === undefined ? tip : undefined}
    data-pulse={pulse ? "" : undefined}
    onClick={onDeploy}
    className={cn("ui-pick", TOKEN_LOOK, "border-dashed")}
  >
    <SlotRing pulse={pulse} filling={filling} />
    {bar && filling === undefined && <TokenStamina stamina={bar} />}
  </button>
);

/** An open slot's dashed ring: a plus, "…" while an army is on its way into it. */
const SlotRing = ({ pulse, filling }: { pulse: boolean; filling?: string }) => (
  <span
    className={cn(
      "flex size-10 shrink-0 items-center justify-center rounded-full border border-hud-line-strong bg-hud-dark text-hud-title text-hud-gold",
      (pulse || filling !== undefined) && "animate-pulse border-hud-line-strong",
    )}
  >
    {filling === undefined ? "+" : "…"}
  </span>
);

export const DeepDrain = ({
  drain,
  words = false,
  compact = false,
}: {
  drain: DeepArmyLife;
  words?: boolean;
  compact?: boolean;
}) => {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const loss = Number(drain.lossPerTick) / RESOURCE_PRECISION;
  const cadence = formatShortDuration(drain.tickSeconds);
  const time = formatDuration(drain.secondsLeft);
  const line = wordTable.deep.poisonPanel(loss, cadence, drain.ticksLeft, time);
  const shown = compact
    ? wordTable.deep.poisonCompact(loss, cadence, time)
    : words
      ? line
      : wordTable.deep.poisonToken(loss);
  const breakdown = words && !compact ? drain.breakdown : undefined;
  return (
    <span
      data-deep-drain={loss}
      data-ticks-left={drain.ticksLeft}
      data-poison
      role="img"
      aria-label={line}
      data-tip={words && !compact ? undefined : line}
      className="deep-poison flex min-w-0 shrink-0 flex-col gap-0.5 self-stretch text-hud-label leading-none text-hud-poison tabular-nums"
    >
      <span className="deep-poison__line">
        <SemanticIcon name="poison" size={16} />
        <span className={cn(compact && "truncate whitespace-nowrap")}>{shown}</span>
        {breakdown && (
          <span className="deep-poison__info" onMouseLeave={() => setBreakdownOpen(false)}>
            <button
              type="button"
              className="deep-poison__btn"
              aria-label={wordTable.deep.poisonBreakdownLabel}
              aria-expanded={breakdownOpen}
              onMouseEnter={() => setBreakdownOpen(true)}
              onClick={() => setBreakdownOpen((open) => !open)}
            >
              i
            </button>
            {breakdownOpen && (
              <span className="deep-poison__popover" role="tooltip" data-deep-poison-breakdown>
                <span className="deep-poison__row">
                  <span>{wordTable.deep.poisonBase}</span>
                  <span>
                    {wordTable.deep.poisonRate(Number(breakdown.baseLossPerTick) / RESOURCE_PRECISION, cadence)}
                  </span>
                </span>
                {breakdown.vitriolActive && (
                  <span className="deep-poison__row">
                    <span>{wordTable.deep.poisonVitriol(nativeOathConstants.VITRIOL_TROOPS_PER_TICK)}</span>
                    <span>
                      {wordTable.deep.poisonRate(Number(breakdown.afterVitriolPerTick) / RESOURCE_PRECISION, cadence)}
                    </span>
                  </span>
                )}
                {breakdown.antidoteRank > 0 && (
                  <span className="deep-poison__row">
                    <span>
                      {wordTable.deep.poisonAntidote(
                        tierNumeral(breakdown.antidoteRank as Rank),
                        breakdown.antidoteReductionTroops,
                      )}
                    </span>
                    <span>
                      {wordTable.deep.poisonRate(Number(breakdown.lossPerTick) / RESOURCE_PRECISION, cadence)}
                    </span>
                  </span>
                )}
                <span className="deep-poison__row" data-total="true">
                  <span>{wordTable.deep.poisonTotal}</span>
                  <span>{wordTable.deep.poisonTotalRate(loss, cadence)}</span>
                </span>
              </span>
            )}
          </span>
        )}
      </span>
      <HudMeter label={line} share={drain.ticksInDay === 0 ? 0 : drain.ticksToEmpty / drain.ticksInDay} />
    </span>
  );
};

/**
 * A desktop row's stamina: the bar in segments, and its exact count beside it ("58/120") in a column wide enough for
 * "150/150", so a full bar and an emptier one end their bars at the same place.
 */
/** A token's stamina: the kit's bar, inset from the token's edge. */
const TokenStamina = ({ stamina }: { stamina: StaminaBar | undefined }) => (
  <span className="w-full px-1.5">
    <HudStamina stamina={stamina} />
  </span>
);
