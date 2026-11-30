import "./oath-pick.css";

import { useState, type CSSProperties, useEffect } from "react";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { configManager } from "@bibliothecadao/eternum";
import { useDockArmies, type DockArmy } from "../hud/dock-armies";
import type { Account } from "starknet";
import {
  DEEP_DEPTH,
  heldOaths,
  isOathSlotRerolled,
  oathCards,
  oathRerollIndex,
  supportsPerSlotOathReroll,
} from "@bibliothecadao/eternum";
import { nativeFragmentConstants, nativeOathConstants, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { aspectVariables } from "@/tokens";
import { HudButton, HudChip, HudModalLayer, HudPortrait } from "@/ui/design-system/kit/hud-elements";
import { OATH_PICK } from "@/ui/design-system/kit/words";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { toast } from "@/ui/features/event-feed/notify";
import {
  formatAmount,
  formatCount,
  formatShort,
  FRAGMENT,
  FRAGMENTS,
  FRONTIER_TROOP_NAMES,
  orderAspect,
  type TroopType,
} from "@bibliothecadao/types";
import { useFragmentCommandEnabled, useFragmentsHeld } from "../value/fragments";
import { useAccountItemCount } from "../value/shop-items";
import type { PickEffectBase } from "../pick-effect-format";
import { usePickEffectBase } from "../pick-effect-text";
import { oathEffectDescription, oathName, oathStatBadge } from "./oath-details";
import { playOnApplied, playSound } from "@/audio/sound-cues";

const REDRAW_COST = nativeFragmentConstants.ITEM_PRICE_OATH_REROLL;
const REDRAW_PRICE = formatCount(REDRAW_COST, FRAGMENT, FRAGMENTS);

const useWaitingPick = (explorerId: number) => {
  const { store } = useNativeFacts(["ArmyProgress", "GameRelease"]);
  const gameId = configManager.getActiveGameId();
  const progress = store.get("ArmyProgress", { game_id: gameId, explorer_id: explorerId });
  if (!progress || progress.oath_pick === 0) return undefined;
  const perSlot = supportsPerSlotOathReroll(store.get("GameRelease", { game_id: gameId })?.release_id);
  return { progress, perSlot };
};

export const useOathWaiting = (explorerId: number) => useWaitingPick(explorerId) !== undefined;

export function FrontierOathPick({ realm }: { realm: NativeRows["Structure"] | null }) {
  const allowed = useUIStore(canIssueOrders);
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  const canReroll = useFragmentCommandEnabled("RerollOath");
  const fragments = useFragmentsHeld();
  const rerollsHeld = useAccountItemCount("OathReroll");
  if (!allowed || !army) return null;
  const rerollAllowed = army.ethereal !== DEEP_DEPTH && canReroll;
  return (
    <WaitingOathPick
      army={army}
      fragments={rerollAllowed ? fragments : null}
      rerollsHeld={rerollAllowed ? rerollsHeld : 0}
    />
  );
}

const WaitingOathPick = ({
  army,
  fragments,
  rerollsHeld,
}: {
  army: DockArmy;
  fragments: number | null;
  rerollsHeld: number;
}) => {
  const waiting = useWaitingPick(army.explorerId);
  if (!waiting) return null;
  return (
    <HudModalLayer>
      <ArmyOathPick
        key={army.explorerId}
        army={army}
        progress={waiting.progress}
        perSlot={waiting.perSlot}
        fragments={fragments}
        rerollsHeld={rerollsHeld}
      />
    </HudModalLayer>
  );
};

function OathChoice({
  id,
  pickBase,
  chosen,
  fresh,
  disabled,
  onChoose,
  swap,
  spread,
}: {
  id: number;
  pickBase: PickEffectBase;
  chosen: boolean;
  fresh: boolean;
  disabled: boolean;
  onChoose: () => void;
  swap?: { index: number; disabled: boolean; rerollsHeld: number; onSwap: () => void };
  spread: boolean;
}) {
  const name = oathName(id);
  const selectedBadge = chosen ? (
    <span className="oath-choice__selected" aria-hidden="true">
      {OATH_PICK.selected}
    </span>
  ) : null;
  const swapAction = fresh ? (
    <span className="oath-choice__new">
      <HudChip tone="good">{OATH_PICK.fresh}</HudChip>
    </span>
  ) : swap ? (
    <button
      type="button"
      className="oath-choice__swap"
      disabled={swap.disabled}
      onClick={swap.onSwap}
      data-reroll-oath={swap.index}
      data-use-oath-reroll={swap.rerollsHeld > 0 ? "" : undefined}
      aria-label={
        swap.rerollsHeld > 0 ? OATH_PICK.swapWithItem(name, swap.rerollsHeld) : OATH_PICK.swapFor(name, REDRAW_PRICE)
      }
    >
      {swap.rerollsHeld > 0 ? (
        <>
          <Icon name={shopItemMeaning("OathReroll")} size={16} />
          <b>{OATH_PICK.rerollItem(swap.rerollsHeld)}</b>
        </>
      ) : (
        <>
          <Icon name="refresh" size={16} />
          {spread && <i>{OATH_PICK.swap} ·</i>}
          <Icon name="fragment" size={16} />
          <b>{formatShort(REDRAW_COST)}</b>
        </>
      )}
    </button>
  ) : null;
  return (
    <div
      className="ui-pick oath-choice"
      data-selected={chosen || undefined}
      data-fresh={fresh || undefined}
      style={aspectOf(id)}
    >
      {spread ? (
        <div className="oath-choice__bar">
          {selectedBadge}
          {swapAction}
        </div>
      ) : (
        selectedBadge
      )}
      <button
        type="button"
        className="oath-choice__pick"
        data-oath-id={id}
        aria-label={chosen ? OATH_PICK.chosen(name) : name}
        disabled={disabled}
        onClick={onChoose}
        title={oathEffectDescription(id, pickBase)}
      >
        <OathFace id={id} pickBase={pickBase} />
      </button>
      {!spread && swapAction}
    </div>
  );
}

const LONG_HERO = 10;
const COMPACT_LONG_HERO = 7;

const heroLengthBand = (hero: string) =>
  hero.length >= LONG_HERO ? "wide" : hero.length >= COMPACT_LONG_HERO ? "compact" : undefined;

const OathFace = ({ id, pickBase }: { id: number; pickBase: PickEffectBase }) => {
  const badge = oathStatBadge(id, pickBase);
  return (
    <>
      <span className="oath-choice__ring" aria-hidden="true">
        <Icon name={orderMeaning(id)} size={46} />
      </span>
      <b className="oath-choice__name">{oathName(id)}</b>
      <span className="oath-choice__well">
        <span className="oath-choice__effect" data-long={heroLengthBand(badge.hero)}>
          <Icon name={badge.icon} size={28} />
          {badge.hero}
        </span>
        <span className="oath-choice__unit">{badge.unit}</span>
      </span>
    </>
  );
};

const aspectOf = (id: number): CSSProperties | undefined => {
  const aspect = orderAspect(id);
  return aspect !== null ? (aspectVariables(aspect) as CSSProperties) : undefined;
};

function ArmyOathPick({
  army,
  progress,
  perSlot,
  fragments,
  rerollsHeld,
}: {
  army: DockArmy;
  progress: NativeRows["ArmyProgress"];
  perSlot: boolean;
  fragments: number | null;
  rerollsHeld: number;
}) {
  const { setup, account } = useGame();
  const baseFor = usePickEffectBase(army.explorerId);
  const allowed = useUIStore(canIssueOrders);
  const sending = useInFlight("army", army.explorerId) !== undefined;
  const [chosenAt, setChosenAt] = useState(0);
  const [swappedAt, setSwappedAt] = useState<number | null>(null);
  const [replacing, setReplacing] = useState(false);
  const held = heldOaths(progress.oaths);
  const full = held.length === progress.oath_slots;
  const cards = oathCards(progress.oath_pick);
  const chosen = cards[Math.min(chosenAt, cards.length - 1)];
  const redrawn = progress.oath_pick >= nativeOathConstants.REROLLED;
  const allRedrawn = perSlot
    ? cards.length > 0 && cards.every((_, index) => isOathSlotRerolled(progress.oath_pick, index))
    : redrawn;
  const anyRerollable = cards.some((id) => oathRerollIndex(progress.oath_pick, progress.oaths, id, perSlot) !== null);
  const canSwap = rerollsHeld > 0 || fragments !== null;
  const busy = !allowed || sending;
  const troopLabel = FRONTIER_TROOP_NAMES[army.troopsFact.category as TroopType].many;
  const spread = useHudLayout() === "desktop";
  useEffect(() => {
    playSound("oath.deal");
  }, [progress.oath_pick]);

  const choose = (oath: number | null, replace: number | null = null) =>
    sendOnce("army", army.explorerId, { order: "use" }, () =>
      setup.systemCalls.choose_oath({
        signer: account.account as unknown as Account,
        explorerId: army.explorerId,
        expectedPick: progress.oath_pick,
        oath,
        replace,
      }),
    )
      .then(playOnApplied(oath === null ? "oath.discard" : "oath.sworn"))
      .catch((error: unknown) => toast.failed(error, OATH_PICK.notChosen));

  const reroll = (index: number) => {
    setSwappedAt(index);
    return sendOnce("army", army.explorerId, { order: "use" }, () =>
      setup.systemCalls.reroll_oath({
        signer: account.account as unknown as Account,
        explorerId: army.explorerId,
        expectedPick: progress.oath_pick,
        index,
      }),
    )
      .then(playOnApplied("oath.reroll"))
      .catch((error: unknown) => toast.failed(error, OATH_PICK.notRedrawn));
  };

  const swapsHint = perSlot
    ? spread
      ? OATH_PICK.swapsPerSlot
      : OATH_PICK.swapsPerSlotShort
    : spread
      ? OATH_PICK.swapsPerPick
      : OATH_PICK.swapsShort;

  return (
    <section
      role="dialog"
      aria-label={replacing ? OATH_PICK.replaceTitle : OATH_PICK.title}
      className="ui ui-panel oath-pick"
      data-oath-pick={progress.oath_pick}
      data-oath-held={progress.oaths}
      data-spread={spread || undefined}
      data-replacing={replacing || undefined}
    >
      <header className="oath-pick__head">
        <HudPortrait icon={army.art} label={army.label} />
        <span className="oath-pick__title">
          <b>{replacing ? OATH_PICK.replaceTitle : OATH_PICK.title}</b>
          <span>
            {OATH_PICK.slotOf(
              Math.min(held.length + 1, progress.oath_slots),
              progress.oath_slots,
              formatAmount(army.troops),
              troopLabel,
            )}
          </span>
        </span>
        {canSwap &&
          (allRedrawn ? (
            <HudChip tone="good">{perSlot ? OATH_PICK.rerollsUsed : OATH_PICK.rerollUsed}</HudChip>
          ) : anyRerollable ? (
            <HudChip>{swapsHint}</HudChip>
          ) : null)}
      </header>
      <div className="oath-pick__body">
        {replacing ? (
          <>
            {held.map((id) => (
              <div key={id} className="oath-choice" style={aspectOf(id)}>
                <button
                  type="button"
                  className="oath-choice__pick"
                  data-replace-oath={id}
                  aria-label={OATH_PICK.replace(oathName(id))}
                  disabled={busy}
                  onClick={() => choose(chosen, id)}
                >
                  <OathFace id={id} pickBase={baseFor(id)} />
                  <span className="oath-choice__cue" aria-hidden="true">
                    {OATH_PICK.replace(oathName(id))}
                  </span>
                </button>
              </div>
            ))}
          </>
        ) : (
          <>
            {cards.map((id, index) => {
              const rerollIndex = oathRerollIndex(progress.oath_pick, progress.oaths, id, perSlot);
              return (
                <OathChoice
                  key={id}
                  id={id}
                  pickBase={baseFor(id)}
                  chosen={id === chosen}
                  fresh={perSlot ? isOathSlotRerolled(progress.oath_pick, index) : redrawn && swappedAt === index}
                  disabled={busy}
                  onChoose={() => {
                    playSound("oath.choose");
                    setChosenAt(index);
                  }}
                  spread={spread}
                  swap={
                    rerollIndex !== null && canSwap
                      ? {
                          index: rerollIndex,
                          rerollsHeld,
                          disabled: busy || (rerollsHeld < 1 && (fragments ?? 0) < REDRAW_COST),
                          onSwap: () => void reroll(rerollIndex),
                        }
                      : undefined
                  }
                />
              );
            })}
          </>
        )}
      </div>
      <footer className="oath-pick__foot">
        {replacing ? (
          <HudButton kind="secondary" disabled={sending} onClick={() => setReplacing(false)}>
            {OATH_PICK.another}
          </HudButton>
        ) : (
          <>
            <HudButton kind="secondary" disabled={busy} data-oath-discard="" onClick={() => choose(null)}>
              {OATH_PICK.discard}
            </HudButton>
            {chosen !== undefined && (
              <HudButton
                kind="primary"
                icon={orderMeaning(chosen)}
                disabled={busy}
                data-oath-swear={chosen}
                onClick={() => (full ? setReplacing(true) : choose(chosen))}
              >
                <span className="oath-pick__swear-label">{OATH_PICK.swear(oathName(chosen))}</span>
              </HudButton>
            )}
          </>
        )}
      </footer>
    </section>
  );
}
