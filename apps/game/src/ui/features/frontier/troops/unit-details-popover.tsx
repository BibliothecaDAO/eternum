import "./unit-details-popover.css";

import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { relicMeaning } from "@/ui/design-system/domain-icon-meaning";
import { HudPortrait } from "@/ui/design-system/kit/hud-elements";
import { HOLD_MS, HOLD_SLOP_PX } from "@/ui/design-system/kit/named-tips";
import { OrderEmblem } from "@/ui/design-system/kit/order-emblem";
import { useSystemBackCloses } from "@/ui/design-system/kit/sheet-closes";
import { words, type TroopFigures } from "@/ui/design-system/kit/words";
import { configManager, heldOaths, resolveFirstStrike, troopMark } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { buildingName, formatExact, formatDuration, type TroopType } from "@bibliothecadao/types";
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

import { useOptionalNativeSelection } from "@/hooks/helpers/use-native-facts";
import { oathEffectDescription, oathName, oathRule } from "../army/oath-details";
import { type ArmyStaminaCosts, troopTraits } from "../deploy/troop-figures";
import { HudPopoverRoot, useHudPixels } from "../hud/hud-popover";
import { type GuardRelicKind, relicBoostCompactStat, relicCompactStat } from "../relics/relic-catalog";
import { readPickEffectBase } from "../pick-effect-text";
import { CombatMarkBadge, combatMarkOf } from "../sites/combat-mark";
import { buildingForTroop } from "./troop-traits-card";

const POPOVER_GAP = 10;
const POPOVER_WIDTH = 304;
const POPOVER_ESTIMATED_HEIGHT = 240;
const VIEWPORT_MARGIN = 12;

export type UnitDetailsRole = keyof typeof words.unitDetails.role;

const ROLE_META = {
  player: { enemy: false, guard: false },
  ownGuard: { enemy: false, guard: true },
  allyGuard: { enemy: false, guard: true },
  beast: { enemy: true, guard: false },
  deepBeast: { enemy: true, guard: false },
  enemyGuard: { enemy: true, guard: true },
  enemyArmy: { enemy: true, guard: false },
} as const satisfies Record<UnitDetailsRole, { enemy: boolean; guard: boolean }>;

interface UnitDetailsRow {
  label: string;
  value: string;
  tone?: "good" | "warn" | "bad";
}

export type UnitRelicBoost =
  | { kind: GuardRelicKind; percentBps: number; secondsLeft: number }
  | { kind: "Antidote"; rank: number; secondsLeft: number };

export interface UnitDetailsSubject {
  role: UnitDetailsRole;
  name: string;
  art: IconMeaning;
  category: TroopType;
  strength?: number;
  cap?: number;
  figures?: TroopFigures;
  staminaCosts?: ArmyStaminaCosts;
  vsCategory?: TroopType;
  oaths?: number;
  relics?: readonly UnitRelicBoost[];
  occupiedOwnSlot?: boolean;
  deepPoison?: { base: number; rate: string };
  share?: string;
  timeLeft?: string;
  actions?: (close: () => void) => ReactNode;
}

type OpenState = { id: string; pinned: boolean } | null;

const useUnitDetailsStore = create<{ open: OpenState }>(() => ({ open: null }));

export const UnitDetailsTrigger = ({
  subject,
  openOnClick = true,
  className,
  children,
}: {
  subject: UnitDetailsSubject;
  openOnClick?: boolean;
  className?: string;
  children: ReactNode;
}) => {
  const root = useContext(HudPopoverRoot);
  const id = useId();
  const openState = useUnitDetailsStore((state) => state.open);
  const open = openState?.id === id;
  const pinned = open && openState.pinned;
  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchOrigin = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);

  const clearHold = useCallback(() => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    touchOrigin.current = null;
  }, []);

  const close = useCallback(() => {
    useUnitDetailsStore.setState((state) => (state.open?.id === id ? { open: null } : state));
  }, [id]);

  const closeHover = useCallback(() => {
    useUnitDetailsStore.setState((state) => (state.open?.id === id && !state.open.pinned ? { open: null } : state));
  }, [id]);

  useEffect(() => {
    return () => {
      clearHold();
      useUnitDetailsStore.setState((state) => (state.open?.id === id ? { open: null } : state));
    };
  }, [clearHold, id]);

  useDismissOnOutsidePress(pinned, close, triggerRef, popoverRef);
  const position = usePopoverPosition(triggerRef, popoverRef, open);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch") return;
    clearHold();
    suppressClick.current = false;
    touchOrigin.current = { x: event.clientX, y: event.clientY };
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      suppressClick.current = true;
      useUnitDetailsStore.setState({ open: { id, pinned: true } });
    }, HOLD_MS);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!touchOrigin.current) return;
    const dx = event.clientX - touchOrigin.current.x;
    const dy = event.clientY - touchOrigin.current.y;
    if (Math.hypot(dx, dy) > HOLD_SLOP_PX) clearHold();
  };

  const onPointerEnter = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    useUnitDetailsStore.setState((state) =>
      state.open?.id === id && state.open.pinned ? state : { open: { id, pinned: false } },
    );
  };

  const onPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    closeHover();
  };

  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const onClick = () => {
    if (!openOnClick) return;
    useUnitDetailsStore.setState((state) =>
      state.open?.id === id && state.open.pinned ? { open: null } : { open: { id, pinned: true } },
    );
  };

  const onContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    if (touchOrigin.current !== null || suppressClick.current || open) event.preventDefault();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (openOnClick && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      onClick();
    }
  };

  return (
    <>
      <div
        ref={triggerRef}
        data-own-overlay=""
        data-unit-details-trigger={subject.name}
        role={openOnClick ? "button" : undefined}
        tabIndex={openOnClick ? 0 : undefined}
        aria-label={openOnClick ? words.unitDetails.inspectLabel(subject.name) : undefined}
        aria-expanded={openOnClick ? open : undefined}
        aria-controls={open ? id : undefined}
        className={`unit-details-trigger ${openOnClick ? "unit-details-trigger--button" : ""} ${className ?? ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={clearHold}
        onPointerCancel={clearHold}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onClickCapture={onClickCapture}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
      {open &&
        createPortal(
          <UnitDetailsCard
            id={id}
            popoverRef={popoverRef}
            subject={subject}
            pinned={pinned}
            position={position}
            onClose={close}
          />,
          root.node ?? document.body,
        )}
    </>
  );
};

const PinnedBackClose = ({ onClose }: { onClose: () => void }) => {
  useSystemBackCloses(onClose);
  return null;
};

const UnitDetailsCard = ({
  id,
  popoverRef,
  subject,
  pinned,
  position,
  onClose,
}: {
  id: string;
  popoverRef: RefObject<HTMLDivElement>;
  subject: UnitDetailsSubject;
  pinned: boolean;
  position: { left: number; top: number; above: boolean } | null;
  onClose: () => void;
}) => {
  const markKey = troopMark(subject.category);
  const mark = combatMarkOf(subject.category);
  const traits = troopTraits(subject.category);
  const { enemy: isEnemy } = ROLE_META[subject.role];
  const calloutHead = buildCalloutHead(subject, markKey, traits);
  const calloutSub = words.unitDetails.strikeRule[markKey];
  const rows = buildDetailRows(subject, traits);
  const oathList = subject.oaths === undefined ? undefined : heldOaths(subject.oaths);
  const style: CSSProperties | undefined = position
    ? {
        left: `${position.left}px`,
        top: `${position.top}px`,
        transform: position.above ? "translateY(-100%)" : undefined,
      }
    : undefined;

  return (
    <div
      ref={popoverRef}
      id={id}
      role={pinned ? "dialog" : "note"}
      aria-label={subject.name}
      tabIndex={pinned ? -1 : undefined}
      data-unit-details-popover=""
      data-pinned={pinned ? "" : undefined}
      className="ui unit-details-popover"
      style={style}
      onKeyDown={
        pinned
          ? (event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              onClose();
            }
          : undefined
      }
    >
      {pinned && <PinnedBackClose onClose={onClose} />}
      <div className="unit-details-popover__head">
        <span className="unit-details-popover__portrait">
          <HudPortrait icon={subject.art} label={subject.name} />
          <CombatMarkBadge category={subject.category} />
        </span>
        <span className="unit-details-popover__title-wrap">
          <span className="unit-details-popover__title">{subject.name}</span>
          <span className="unit-details-popover__role" data-tone={isEnemy ? "bad" : "good"}>
            {`${words.unitDetails.role[subject.role]} · ${mark.label}`}
          </span>
        </span>
        {pinned && (
          <button type="button" className="unit-details-popover__close" aria-label={words.close} onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        )}
      </div>
      <div className="unit-details-popover__callout">
        <span className="unit-details-popover__callout-head">
          <Icon name={mark.icon} size={15} />
          <span>{calloutHead}</span>
        </span>
        <span className="unit-details-popover__callout-sub">{calloutSub}</span>
      </div>
      {rows.length > 0 && (
        <div className="unit-details-popover__rows">
          {rows.map((row) => (
            <div key={row.label} className="unit-details-popover__row">
              <span className="unit-details-popover__label">{row.label}</span>
              <span className="unit-details-popover__value" data-tone={row.tone}>
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}
      {oathList !== undefined && <UnitOathsSection oaths={oathList} deepLossPerTick={subject.deepPoison?.base} />}
      {subject.relics !== undefined && <UnitRelicsSection relics={subject.relics} />}
      {subject.occupiedOwnSlot && <span>{words.deep.gainsNoLoadout}</span>}
      {pinned && subject.actions && (
        <div className="unit-details-popover__actions" data-unit-details-actions="">
          {subject.actions(onClose)}
        </div>
      )}
    </div>
  );
};

const GAME_REGEN_MODELS = ["GameRegistry", "SliceRules"] as const;

const readGameRegen = (store: NativeFactStore) => {
  const { staminaPerSecond, clockScale } = readPickEffectBase(store, configManager.getActiveGameId());
  return { staminaPerSecond, clockScale };
};

const useGameRegen = () => useOptionalNativeSelection(GAME_REGEN_MODELS, readGameRegen, undefined);

const UnitOathsSection = ({ oaths, deepLossPerTick }: { oaths: readonly number[]; deepLossPerTick?: number }) => {
  const regen = useGameRegen();
  return (
    <div className="unit-details-popover__section" data-unit-oaths="">
      <span className="unit-details-popover__section-head">{words.unitDetails.oaths}</span>
      {oaths.length === 0 ? (
        <span className="unit-details-popover__empty">{words.unitDetails.noOaths}</span>
      ) : (
        <ul className="unit-details-popover__list">
          {oaths.map((id) => {
            return (
              <li key={id} className="unit-details-popover__item" data-unit-oath={id}>
                <OrderEmblem order={id} size={16} decorative />
                <span className="unit-details-popover__item-name">{oathName(id)}</span>
                <span className="unit-details-popover__item-effect">
                  {oathEffectDescription(id, { deepLossPerTick, ...regen })}
                </span>
                <span className="unit-details-popover__item-rule">{oathRule(id)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const UnitRelicsSection = ({ relics }: { relics: readonly UnitRelicBoost[] }) => (
  <div className="unit-details-popover__section" data-unit-relics="">
    <span className="unit-details-popover__section-head">{words.unitDetails.relics}</span>
    {relics.length === 0 ? (
      <span className="unit-details-popover__empty">{words.unitDetails.noRelics}</span>
    ) : (
      <ul className="unit-details-popover__list">
        {relics.map((relic) => (
          <li key={relic.kind} className="unit-details-popover__item" data-unit-relic={relic.kind}>
            <Icon name={relicMeaning(relic.kind)} size={16} />
            <span className="unit-details-popover__item-name">{words.relic.kinds[relic.kind]}</span>
            <span className="unit-details-popover__item-effect">
              {`${relic.kind === "Antidote" ? relicCompactStat(relic) : relicBoostCompactStat(relic.kind, relic.percentBps)} · ${words.relic.timeLeft(formatDuration(relic.secondsLeft, { days: false }))}`}
            </span>
          </li>
        ))}
      </ul>
    )}
  </div>
);

function buildCalloutHead(
  subject: UnitDetailsSubject,
  markKey: ReturnType<typeof troopMark>,
  traits: ReturnType<typeof troopTraits>,
): string {
  const { guard: isGuard } = ROLE_META[subject.role];
  const prefix = isGuard ? words.unitDetails.classGuard(markKey) : words.unitDetails.classUnit(markKey);
  if (subject.role === "beast" || subject.role === "deepBeast" || !subject.figures) {
    return prefix;
  }
  const headline = words.unitDetails.headline(traits, subject.figures);
  return headline ? `${prefix} · ${headline}` : prefix;
}

function buildDetailRows(subject: UnitDetailsSubject, traits: ReturnType<typeof troopTraits>): UnitDetailsRow[] {
  const rows: UnitDetailsRow[] = [];
  if (subject.strength !== undefined) {
    const value =
      subject.cap !== undefined
        ? `${formatExact(subject.strength)} / ${formatExact(subject.cap)}`
        : formatExact(subject.strength);
    rows.push({ label: words.unitDetails.rows.strength, value });
  }
  if (subject.role === "player" && subject.figures) {
    if (traits.damageCut) {
      rows.push({
        label: words.unitDetails.rows.damage,
        value: words.troopTrait.damageValue(traits.damageCut, subject.figures),
        tone: "warn",
      });
    }
    if (traits.guard) {
      rows.push({
        label: words.unitDetails.rows.guardDeep,
        value: words.troopTrait.guardValue(subject.figures),
        tone: "good",
      });
    }
    const revealStamina =
      subject.staminaCosts?.reveal ?? (traits.scout ? subject.figures.scoutReveal : subject.figures.baseReveal);
    const attackStamina = subject.staminaCosts?.attack ?? subject.figures.attackStamina;
    rows.push({
      label: words.unitDetails.rows.revealStamina,
      value: words.unitDetails.staminaPerTile(revealStamina),
      tone: revealStamina < subject.figures.baseReveal ? "good" : undefined,
    });
    rows.push({
      label: words.unitDetails.rows.attackStamina,
      value: words.unitDetails.staminaCost(attackStamina),
      tone: attackStamina < subject.figures.attackStamina ? "good" : undefined,
    });
    rows.push({
      label: words.unitDetails.rows.trainedAt,
      value: buildingName(buildingForTroop(subject.category), true),
    });
  } else {
    const { guard: isGuard, enemy: isEnemy } = ROLE_META[subject.role];
    if (isGuard && traits.guard && subject.figures) {
      rows.push({
        label: words.unitDetails.rows.guardDeep,
        value: words.troopTrait.guardValue(subject.figures),
        tone: isEnemy ? "warn" : "good",
      });
    }
    if (subject.share) {
      rows.push({ label: words.unitDetails.rows.share, value: subject.share });
    }
    if (subject.deepPoison) {
      rows.push({ label: words.unitDetails.rows.poison, value: subject.deepPoison.rate });
    }
    if (subject.timeLeft) {
      rows.push({ label: words.unitDetails.rows.timeLeft, value: subject.timeLeft });
    }
    if (subject.vsCategory !== undefined) {
      const strike = resolveFirstStrike(subject.vsCategory, subject.category);
      rows.push({
        label: words.unitDetails.rows.matchup,
        value:
          strike === "attacker"
            ? words.unitDetails.matchup.attacker
            : strike === "defender"
              ? words.unitDetails.matchup.defender
              : words.unitDetails.matchup.simultaneous,
        tone: strike === "attacker" ? "good" : strike === "defender" ? "warn" : undefined,
      });
    }
  }
  return rows;
}

function usePopoverPosition(trigger: RefObject<HTMLElement>, popover: RefObject<HTMLElement>, open: boolean) {
  const toHud = useHudPixels();
  const [position, setPosition] = useState<{ left: number; top: number; above: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const update = () => {
      const triggerEl = trigger.current;
      if (!triggerEl) return;
      const drawn = (element: HTMLElement) => {
        const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
        return {
          left: toHud(left),
          right: toHud(right),
          top: toHud(top),
          bottom: toHud(bottom),
          width: toHud(width),
          height: toHud(height),
        };
      };
      const rect = drawn(triggerEl);
      const vw = toHud(window.innerWidth || 1024);
      const vh = toHud(window.innerHeight || 768);
      const height = (popover.current && drawn(popover.current).height) || POPOVER_ESTIMATED_HEIGHT;
      const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);
      const sheet = triggerEl.closest<HTMLElement>("[data-kit-sheet]");
      if (sheet) {
        const sheetRect = drawn(sheet);
        const leftSpace = sheetRect.left - POPOVER_GAP - VIEWPORT_MARGIN;
        const rightSpace = vw - sheetRect.right - POPOVER_GAP - VIEWPORT_MARGIN;
        if (Math.max(leftSpace, rightSpace) >= width) {
          const left = leftSpace >= rightSpace ? sheetRect.left - POPOVER_GAP - width : sheetRect.right + POPOVER_GAP;
          const top = Math.max(VIEWPORT_MARGIN, Math.min(vh - height - VIEWPORT_MARGIN, rect.top));
          setPosition({ left: Math.round(left), top: Math.round(top), above: false });
          return;
        }
      }
      const center = rect.left + rect.width / 2;
      const left = Math.max(VIEWPORT_MARGIN, Math.min(vw - width - VIEWPORT_MARGIN, center - width / 2));
      const above = rect.top > vh * 0.45;
      const top = above
        ? Math.max(VIEWPORT_MARGIN + height, Math.min(vh - VIEWPORT_MARGIN, rect.top - POPOVER_GAP))
        : Math.max(VIEWPORT_MARGIN, Math.min(vh - height - VIEWPORT_MARGIN, rect.bottom + POPOVER_GAP));
      setPosition({ left: Math.round(left), top: Math.round(top), above });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, trigger, popover, toHud]);
  return position;
}

function useDismissOnOutsidePress(
  open: boolean,
  close: () => void,
  trigger: RefObject<HTMLElement>,
  popover: RefObject<HTMLElement>,
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.current?.contains(target) && !popover.current?.contains(target)) close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, close, trigger, popover]);
}
