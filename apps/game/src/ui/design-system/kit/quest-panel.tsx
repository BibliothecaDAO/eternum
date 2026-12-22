import { type CSSProperties, type ReactNode, type Ref, useLayoutEffect, useRef, useState } from "react";

import type { AspectId } from "@bibliothecadao/types";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";

import { HudButton, HudIconButton, HudMeter } from "./hud-elements";
import { words } from "./words";

export const QUEST_TONES = {
  quest: "var(--hud-standing-quest)",
  done: "var(--hud-good)",
  claimed: "var(--hud-standing-claimed)",
  bane: "var(--hud-bane)",
  "bane-held": "var(--hud-standing-bane-held)",
  "bane-broken": "var(--hud-good)",
  aspect: "var(--quest-aspect)",
} as const;

export type QuestTone = keyof typeof QUEST_TONES;

export type QuestPicture = { icon: IconMeaning; alt: string };

export type QuestBadge = { aspect: AspectId } | { icon: IconMeaning };

export const HudQuestPanel = ({
  layout,
  tone,
  aspect,
  picture,
  badge,
  kicker,
  title,
  label,
  ribbon,
  controls,
  attributes,
  panelRef,
  children,
}: {
  layout: "desktop" | "phone";
  tone: QuestTone;
  aspect?: AspectId;
  picture?: QuestPicture;
  badge?: QuestBadge;
  kicker?: string;
  title: ReactNode;
  label: string;
  ribbon?: ReactNode;
  controls?: ReactNode;
  attributes?: Record<string, string | number | undefined>;
  panelRef?: Ref<HTMLElement>;
  children?: ReactNode;
}) => (
  <aside
    ref={panelRef}
    {...attributes}
    aria-label={kicker ? `${kicker}: ${label}` : label}
    className="ui-quest pointer-events-auto"
    data-layout={layout}
    data-quest-tone={tone}
    style={questToneStyle(tone, aspect)}
  >
    {picture && (
      <span className="ui-quest__picture">
        <Icon
          name={picture.icon}
          size={layout === "phone" ? 64 : 96}
          alt={picture.alt}
          className="ui-quest__painting"
        />
        {badge && <QuestBadgeMark badge={badge} />}
      </span>
    )}
    <span className="ui-quest__body">
      <span className="ui-quest__head">
        <span className="ui-quest__heading">
          {kicker && layout === "desktop" && <span className="ui-quest__kicker">{kicker}</span>}
          <span className="ui-quest__title">{title}</span>
        </span>
        {controls && <span className="ui-quest__controls">{controls}</span>}
      </span>
      {ribbon}
      {children}
    </span>
  </aside>
);

const questToneStyle = (tone: QuestTone, aspect: AspectId | undefined) =>
  ({ ...(aspect === undefined ? {} : aspectVariables(aspect)), "--quest-tone": QUEST_TONES[tone] }) as CSSProperties;

const QuestBadgeMark = ({ badge }: { badge: QuestBadge }) => (
  <span className="ui-quest__badge" aria-hidden="true">
    {"aspect" in badge ? (
      <AspectMark aspect={badge.aspect} size={18} decorative />
    ) : (
      <Icon name={badge.icon} size={20} />
    )}
  </span>
);

export const HudQuestControl = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" className="ui-quest__control" onClick={onClick}>
    {children}
  </button>
);

export const HudQuestClose = ({ onClose }: { onClose: () => void }) => (
  <HudIconButton icon="close" label={words.close} kind="quiet" size="sm" onClick={onClose} />
);

export const HudQuestRibbon = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="ui-quest__ribbon" data-bane-row role="img" aria-label={label}>
    {children}
  </span>
);

export const HudQuestLine = ({ end, children }: { end?: ReactNode; children: ReactNode }) => (
  <span className="ui-quest__row" data-quest-line="">
    <span className="ui-quest__line" data-quest-objective>
      {children}
    </span>
    {end}
  </span>
);

export const HudQuestDetail = ({ children }: { children: ReactNode }) => (
  <span className="ui-quest__detail" data-quest-detail="">
    {children}
  </span>
);

export const HudQuestTrack = ({
  share,
  label,
  count,
  warning,
}: {
  share: number;
  label: string;
  count: string;
  warning?: ReactNode;
}) => (
  <span className="ui-quest__row" data-quest-track="">
    {warning ?? (
      <>
        <HudMeter share={Math.min(1, share)} label={label} />
        <span className="ui-quest__count">{count}</span>
      </>
    )}
  </span>
);

export type QuestReward = {
  icon: IconMeaning;
  full: string;
  short: string;
  label: string;
  gold?: boolean;
  spent?: boolean;
  attributes?: Record<string, string | undefined>;
};

export const HudQuestRewards = ({
  rewards,
  extra,
  end,
}: {
  rewards: readonly QuestReward[];
  extra?: ReactNode;
  end?: ReactNode;
}) => {
  const { row, compact } = useShortWhenFullOverflows(rewards.map((reward) => reward.full).join("|"));
  return (
    <span className="ui-quest__row" data-quest-rewards="">
      <span ref={row} className="ui-quest__rewards" data-short-figures={compact || undefined}>
        {rewards.map((reward) => (
          <QuestRewardMark key={reward.label} reward={reward} compact={compact} />
        ))}
        {extra}
      </span>
      <span className="ui-quest__end">{end}</span>
    </span>
  );
};

const useShortWhenFullOverflows = (figures: string) => {
  const row = useRef<HTMLSpanElement>(null);
  const [compact, setCompact] = useState(false);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    setCompact(false);
  }, [figures, width]);
  useLayoutEffect(() => {
    const element = row.current;
    if (!compact && element && element.scrollWidth > element.clientWidth) setCompact(true);
  }, [compact, figures, width]);
  return { row, compact };
};

const QuestRewardMark = ({ reward, compact }: { reward: QuestReward; compact: boolean }) => (
  <span
    {...reward.attributes}
    className="ui-quest__reward"
    data-gold={reward.gold || undefined}
    data-spent={reward.spent || undefined}
    role="img"
    aria-hidden={reward.spent || undefined}
    aria-label={reward.label}
  >
    <Icon name={reward.icon} size={18} />
    {compact ? reward.short : reward.full}
  </span>
);

export const HudQuestTwice = ({ spent = false }: { spent?: boolean }) => (
  <span
    className="ui-quest__twice"
    data-bane-twice
    data-spent={spent || undefined}
    role="img"
    aria-hidden={spent || undefined}
    aria-label={words.dayBanner.twiceIfBroken}
  >
    {words.dayBanner.twiceTag}
  </span>
);

export const HudQuestClaim = ({
  twice = false,
  claiming,
  onClaim,
}: {
  twice?: boolean;
  claiming: boolean;
  onClaim: () => void;
}) => (
  <HudButton
    kind="primary"
    size="sm"
    data-quest-claim=""
    busy={claiming ? words.dayBanner.claiming : undefined}
    onClick={onClaim}
  >
    {twice ? words.dayBanner.claimTwice : words.dayBanner.claim}
  </HudButton>
);

export const HudQuestDone = ({ label = words.dayBanner.claimed }: { label?: string }) => (
  <span className="ui-quest__done" data-quest-check="" role="img" aria-label={label}>
    <Icon name="check" size={18} />
  </span>
);

export const HudQuestWarning = ({ line }: { line: string }) => (
  <span role="alert" data-quest-cap-warning="" className="ui-quest__warning">
    <Icon name="warning" size={16} />
    <span>{line}</span>
  </span>
);
