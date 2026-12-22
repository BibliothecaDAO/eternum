import "./oath-pick.css";
import { type CSSProperties } from "react";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { configManager } from "@bibliothecadao/eternum";
import { useDockArmies, type DockArmy } from "../hud/dock-armies";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import { type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { aspectVariables } from "@/tokens";
import { HudButton, HudChip, HudConfirm, HudModalLayer, HudPortrait } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { sharedWords, formatAmount, formatShort, orderAspect, type TroopType } from "@bibliothecadao/types";
import { useFragmentCommandEnabled, useFragmentsHeld } from "../value/fragments";
import { useAccountItemCount } from "../value/shop-items";
import type { PickEffectBase } from "../pick-effect-format";
import { usePickEffectBase } from "../pick-effect-text";
import { useVictoryBurstPlaying } from "../sites/victory-burst";
import { heroText, oathName, oathRule, oathStatBadge } from "./oath-details";
import { OathHeroFigure } from "./oath-hero-figure";
import { type Asking, type CardReroll, REDRAW_COST, REDRAW_PRICE, useOathPick } from "./use-oath-pick";

const useWaitingPick = (explorerId: number) => {
  const { store } = useNativeFacts(["ArmyProgress"]);
  const progress = store.get("ArmyProgress", { game_id: configManager.getActiveGameId(), explorer_id: explorerId });
  return progress && progress.oath_pick !== 0 ? progress : undefined;
};

export const useOathWaiting = (explorerId: number) => useWaitingPick(explorerId) !== undefined;

export function FrontierOathPick({ realm }: { realm: NativeRows["Structure"] | null }) {
  const allowed = useUIStore(canIssueOrders);
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const army = useDockArmies(realm).find(({ explorerId }) => explorerId === selectedId);
  const canReroll = useFragmentCommandEnabled("RerollOath");
  const fragments = useFragmentsHeld();
  const rerollsHeld = useAccountItemCount("OathReroll");
  const victoryPlaying = useVictoryBurstPlaying();
  if (!allowed || !army || victoryPlaying) return null;
  const rerollAllowed = army.ethereal !== DEEP_DEPTH && canReroll;
  return (
    <WaitingOathPick
      army={army}
      fragments={rerollAllowed ? fragments : null}
      rerollsHeld={rerollAllowed ? (rerollsHeld ?? 0) : 0}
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
  const progress = useWaitingPick(army.explorerId);
  if (!progress) return null;
  return (
    <HudModalLayer>
      <ArmyOathPick
        key={army.explorerId}
        army={army}
        progress={progress}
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
  sworn,
  disabled,
  onChoose,
  reroll,
}: {
  id: number;
  pickBase: PickEffectBase;
  chosen: boolean;
  fresh: boolean;
  sworn: boolean;
  disabled: boolean;
  onChoose: () => void;
  reroll?: CardReroll;
}) {
  const name = oathName(id);
  return (
    <div
      className="ui-pick oath-choice"
      data-selected={chosen || undefined}
      data-fresh={fresh || undefined}
      data-sworn={sworn || undefined}
      style={aspectOf(id)}
    >
      <div className="oath-choice__bar">
        {chosen && (
          <span className="oath-choice__selected" aria-hidden="true">
            {words.oathPick.selected}
          </span>
        )}
        {fresh ? (
          <span className="oath-choice__new">
            <HudChip tone="good">{words.oathPick.fresh}</HudChip>
          </span>
        ) : (
          reroll && <RerollButton name={name} reroll={reroll} />
        )}
      </div>
      <button
        type="button"
        className="oath-choice__pick"
        data-oath-id={id}
        aria-label={chosen ? words.oathPick.chosen(name) : name}
        disabled={disabled || sworn}
        onClick={onChoose}
        title={oathRule(id)}
      >
        <OathFace id={id} pickBase={pickBase} />
        {sworn && <span className="oath-choice__cue">{words.oathPick.swornInRealm}</span>}
      </button>
    </div>
  );
}

const RerollButton = ({ name, reroll }: { name: string; reroll: CardReroll }) => (
  <button
    type="button"
    className="oath-choice__reroll"
    disabled={reroll.disabled}
    onClick={reroll.onReroll}
    data-reroll-oath={reroll.index}
    data-use-oath-reroll={reroll.rerollsHeld > 0 ? "" : undefined}
    data-asked={reroll.asked ? "" : undefined}
    aria-label={
      reroll.rerollsHeld > 0
        ? words.oathPick.rerollWithItem(name, reroll.rerollsHeld)
        : words.oathPick.rerollFor(name, REDRAW_PRICE)
    }
  >
    <Icon name="refresh" size={16} />
  </button>
);

const RerollCost = ({ rerollsHeld }: { rerollsHeld: number }) =>
  rerollsHeld > 0 ? (
    <HudChip icons={[shopItemMeaning("OathReroll")]}>{words.oathPick.rerollsHeld(rerollsHeld)}</HudChip>
  ) : (
    <HudChip icons={["fragment"]}>{formatShort(REDRAW_COST)}</HudChip>
  );

const OathQuestion = ({
  asking,
  rerollsHeld,
  onConfirm,
  onCancel,
}: {
  asking: Asking;
  rerollsHeld: number;
  onConfirm: () => Promise<unknown>;
  onCancel: () => void;
}) =>
  asking.kind === "reroll" ? (
    <RerollConfirm id={asking.id} rerollsHeld={rerollsHeld} onConfirm={onConfirm} onCancel={onCancel} />
  ) : (
    <ReplaceConfirm lost={asking.lost} sworn={asking.sworn} onConfirm={onConfirm} onCancel={onCancel} />
  );

const RerollConfirm = ({
  id,
  rerollsHeld,
  onConfirm,
  onCancel,
}: {
  id: number;
  rerollsHeld: number;
  onConfirm: () => Promise<unknown>;
  onCancel: () => void;
}) => (
  <HudConfirm
    question={words.oathPick.rerollQuestion(oathName(id))}
    verb={words.oathPick.reroll}
    onConfirm={onConfirm}
    onCancel={onCancel}
  >
    {rerollsHeld > 0 ? words.oathPick.rerollPaysItem : words.oathPick.rerollPays(REDRAW_PRICE)}
  </HudConfirm>
);

const ReplaceConfirm = ({
  lost,
  sworn,
  onConfirm,
  onCancel,
}: {
  lost: number;
  sworn: number;
  onConfirm: () => Promise<unknown>;
  onCancel: () => void;
}) => (
  <HudConfirm
    question={words.oathPick.replaceQuestion(oathName(lost), oathName(sworn))}
    verb={words.oathPick.replace(oathName(lost))}
    tone="bad"
    onConfirm={onConfirm}
    onCancel={onCancel}
  >
    {words.oathPick.replaceLoses(oathName(lost))}
  </HudConfirm>
);

const OathFace = ({ id, pickBase }: { id: number; pickBase: PickEffectBase }) => {
  const badge = oathStatBadge(id, pickBase);
  return (
    <>
      <span className="oath-choice__ring" aria-hidden="true">
        <Icon name={orderMeaning(id)} size={46} />
      </span>
      <b className="oath-choice__name">{oathName(id)}</b>
      <span className="oath-choice__well" data-oath-figure="">
        <span className="oath-choice__effect" style={{ "--hero-chars": heroText(badge.hero).length } as CSSProperties}>
          <Icon name={badge.icon} size={28} />
          <OathHeroFigure hero={badge.hero} />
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
  fragments,
  rerollsHeld,
}: {
  army: DockArmy;
  progress: NativeRows["ArmyProgress"];
  fragments: number | null;
  rerollsHeld: number;
}) {
  const pick = useOathPick(army, progress, fragments, rerollsHeld);
  const { held, cards, chosen, full, busy, sending, replacing, asking, offersReroll } = pick;
  const { choose, choosing, setReplacing, ask, stopAsking, answerAsked, cardAt } = pick;
  const baseFor = usePickEffectBase(army.explorerId);
  const troopLabel = sharedWords.frontierTroopNames[army.troopsFact.category as TroopType].other;
  const spread = useHudLayout() === "desktop";
  return (
    <section
      role="dialog"
      aria-label={replacing ? words.oathPick.replaceTitle : words.oathPick.title}
      className="ui ui-panel oath-pick"
      data-oath-pick={progress.oath_pick}
      data-oath-held={progress.oaths}
      data-spread={spread || undefined}
      data-replacing={replacing || undefined}
    >
      <header className="oath-pick__head">
        <HudPortrait icon={army.art} label={army.label} />
        <span className="oath-pick__title">
          <b>{replacing ? words.oathPick.replaceTitle : words.oathPick.title}</b>
          <span>
            {words.oathPick.slotOf(
              Math.min(held.length + 1, progress.oath_slots),
              progress.oath_slots,
              formatAmount(army.troops),
              troopLabel,
            )}
          </span>
        </span>
        {offersReroll && !replacing && <RerollCost rerollsHeld={rerollsHeld} />}
      </header>
      <div className="oath-pick__body">
        {replacing ? (
          <>
            {held.map((id) => (
              <div
                key={id}
                className="oath-choice"
                data-asked={asking?.kind === "replace" && asking.lost === id ? "" : undefined}
                style={aspectOf(id)}
              >
                <button
                  type="button"
                  className="oath-choice__pick"
                  data-replace-oath={id}
                  aria-label={words.oathPick.replace(oathName(id))}
                  disabled={busy}
                  onClick={() => chosen !== undefined && ask({ kind: "replace", lost: id, sworn: chosen })}
                >
                  <OathFace id={id} pickBase={baseFor(id)} />
                  <span className="oath-choice__cue" aria-hidden="true">
                    {words.oathPick.replace(oathName(id))}
                  </span>
                </button>
              </div>
            ))}
          </>
        ) : (
          <>
            {cards.map((id, index) => {
              const { fresh, sworn, reroll } = cardAt(id, index);
              return (
                <OathChoice
                  key={id}
                  id={id}
                  pickBase={baseFor(id)}
                  chosen={id === chosen}
                  fresh={fresh}
                  sworn={sworn}
                  disabled={busy}
                  onChoose={() => choosing(index)}
                  reroll={reroll}
                />
              );
            })}
          </>
        )}
      </div>
      {asking ? (
        <OathQuestion
          asking={asking}
          rerollsHeld={rerollsHeld}
          onConfirm={() => answerAsked(asking).finally(stopAsking)}
          onCancel={stopAsking}
        />
      ) : (
        <footer className="oath-pick__foot">
          {replacing ? (
            <HudButton kind="secondary" disabled={sending} onClick={() => setReplacing(false)}>
              {words.oathPick.another}
            </HudButton>
          ) : (
            <>
              <HudButton kind="secondary" disabled={busy} data-oath-discard="" onClick={() => choose(null)}>
                {words.oathPick.discard}
              </HudButton>
              {chosen !== undefined && (
                <HudButton
                  kind="primary"
                  icon={orderMeaning(chosen)}
                  disabled={busy}
                  data-oath-swear={chosen}
                  onClick={() => (full ? setReplacing(true) : choose(chosen))}
                >
                  <span className="oath-pick__swear-label">{words.oathPick.swear(oathName(chosen))}</span>
                </HudButton>
              )}
            </>
          )}
        </footer>
      )}
    </section>
  );
}
