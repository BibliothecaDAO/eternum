import "./aspect-status-card.css";

import { aspectName, formatExact, formatShort } from "@bibliothecadao/types";
import { useState, type CSSProperties } from "react";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { ASPECT_PAGE_WORDS, OF, SEASON_BOARD_WORDS, SEASON_WORDS, TRIUMPH_WORDS } from "@/ui/design-system/kit/words";

import {
  completedStagesOf,
  TRIUMPH_ICONS,
  triumphTimingLine,
  type AspectCardData,
  type AspectStatusBadge,
  type AspectTriumphChip,
  type TriumphStatus,
} from "./aspect-status-model";

interface AspectStatusCardProps {
  card: AspectCardData;
  surface: "hud" | "shell";
  compact?: boolean;
  phone?: boolean;
  onSelect?: () => void;
}

export const AspectStatusCard = ({
  card,
  surface,
  compact = false,
  phone = false,
  onSelect,
}: AspectStatusCardProps) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const completed = completedStagesOf(card.height, card.finishHeight, card.stages);
  const name = aspectName(card.aspectId);
  const altarShare =
    card.altar && card.altar.threshold > 0 ? Math.min(1, Math.max(0, card.altar.charge / card.altar.threshold)) : 0;
  const unknownStatus = card.baneState === "unknown" || card.triumphs.some((triumph) => triumph.status === "unknown");

  return (
    <article
      data-aspect-card={surface}
      data-aspect-id={card.aspectId}
      data-stage={completed}
      data-own={card.own || undefined}
      data-height={card.height}
      data-bane-state={card.baneState}
      style={aspectVariables(card.aspectId) as CSSProperties}
      className={
        surface === "hud"
          ? "season-aspect aspect-card aspect-card--hud"
          : compact
            ? "hyper-tile hyper-tile--compact aspect-card aspect-card--shell aspect-card--compact"
            : "hyper-tile aspect-card aspect-card--shell"
      }
      aria-label={ASPECT_PAGE_WORDS.height(card.height, card.finishHeight)}
    >
      <div className="season-aspect__head aspect-card__head">
        <span className="aspect-card__who">
          {surface === "hud" && <span className="season-aspect__rank">{SEASON_BOARD_WORDS.place(card.rank)}</span>}
          <AspectMark aspect={card.aspectId} size={compact ? 18 : 20} decorative />
          {onSelect ? (
            <button type="button" className="aspect-card__name-btn" onClick={onSelect}>
              <span className="season-aspect__name aspect-card__name">{name}</span>
            </button>
          ) : (
            <span className="season-aspect__name aspect-card__name">{name}</span>
          )}
        </span>
        {surface === "hud" ? (
          <span className="season-aspect__height aspect-card__height">
            <b>{formatExact(card.height)}</b>/{formatShort(card.finishHeight)}
          </span>
        ) : (
          <span className="aspect-card__bar-meta">
            <b className="aspect-card__count">{formatExact(card.height)}</b>
            <span className="aspect-card__goal">{`${OF} ${formatExact(card.finishHeight)}`}</span>
          </span>
        )}
      </div>

      {(card.badges.length > 0 || unknownStatus) && <AspectBadges badges={card.badges} unknownStatus={unknownStatus} />}

      <div className="aspect-card__bars">
        <div className="aspect-card__race">
          <div
            className="season-aspect__stages aspect-card__pips"
            data-stage-triumphs
            aria-label={ASPECT_PAGE_WORDS.stage(card.stage, card.stages)}
          >
            {Array.from({ length: card.stages }, (_, index) => (
              <StagePip
                key={index}
                index={index}
                stages={card.stages}
                done={index < completed}
                current={index === completed && completed < card.stages}
                triumph={card.triumphs[index]}
                finishHeight={card.finishHeight}
                compact={compact}
                showMarker={!compact}
                open={openIndex === index}
                onToggle={() => setOpenIndex((cur) => (cur === index ? null : index))}
                onClose={() => setOpenIndex((cur) => (cur === index ? null : cur))}
              />
            ))}
          </div>
        </div>

        {card.altar && (
          <div
            className="aspect-card__bane"
            data-aspect-bane-bar
            data-charge={card.altar.charge}
            data-threshold={card.altar.threshold}
          >
            <div className="aspect-card__bane-head">
              <span className="aspect-card__bane-label">{SEASON_BOARD_WORDS.altar}</span>
              <span className="aspect-card__bane-val">
                {SEASON_BOARD_WORDS.altarCharge(card.altar.charge, card.altar.threshold)}
              </span>
            </div>
            <span className="aspect-card__bane-track" aria-hidden="true">
              <i style={{ width: `${Math.round(altarShare * 100)}%` }} />
            </span>
          </div>
        )}
      </div>

      <div className="season-aspect__foot aspect-card__foot">
        {card.pool !== undefined ? (
          <span className="season-aspect__pool" aria-label={SEASON_BOARD_WORDS.pool(card.pool)}>
            <Icon name="lords" size={15} />
            {phone ? formatShort(card.pool) : SEASON_BOARD_WORDS.pool(card.pool)}
          </span>
        ) : (
          <span className="aspect-card__stage-word">{ASPECT_PAGE_WORDS.stage(card.stage, card.stages)}</span>
        )}
        {card.members !== null && (
          <span className="season-aspect__members aspect-card__members">
            <Icon name="people" size={14} />
            {formatExact(card.members)}
          </span>
        )}
      </div>
    </article>
  );
};

export const TriumphTooltip = ({
  title,
  heightLabel,
  rule,
  timing,
  status,
  edge,
}: {
  title: string;
  heightLabel?: string;
  rule?: string | null;
  timing?: string | null;
  status?: TriumphStatus;
  edge: "start" | "center" | "end";
}) => (
  <span className="aspect-card__tip" role="tooltip" data-edge={edge}>
    <span className="aspect-card__tip-head">
      <span className="aspect-card__tip-name">{title}</span>
      {heightLabel && <span className="aspect-card__tip-height">{heightLabel}</span>}
    </span>
    {rule && <span className="aspect-card__tip-rule">{rule}</span>}
    {timing && (
      <span className="aspect-card__tip-timing" data-triumph-status={status}>
        {timing}
      </span>
    )}
  </span>
);

const AspectBadges = ({ badges, unknownStatus }: { badges: readonly AspectStatusBadge[]; unknownStatus: boolean }) => (
  <div className="aspect-card__badges" data-aspect-badges>
    {badges.map((badge, index) => (
      <span
        key={`${badge.kind}-${index}`}
        className="aspect-card__badge"
        data-badge-kind={badge.kind}
        title={badge.detail}
      >
        <Icon name={badge.icon} size={12} />
        <span className="aspect-card__badge-text">{badge.label}</span>
      </span>
    ))}
    {unknownStatus && (
      <span
        className="aspect-card__badge aspect-card__badge--unknown"
        data-state="unknown"
        aria-busy="true"
        aria-label={TRIUMPH_WORDS.statusLoading}
      />
    )}
  </div>
);

const StagePip = ({
  index,
  stages,
  done,
  current,
  triumph,
  finishHeight,
  compact,
  showMarker,
  open,
  onToggle,
  onClose,
}: {
  index: number;
  stages: number;
  done: boolean;
  current: boolean;
  triumph: AspectTriumphChip | undefined;
  finishHeight: number;
  compact: boolean;
  showMarker: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) => {
  const icon: IconMeaning = triumph ? TRIUMPH_ICONS[triumph.stage] : "crown";
  const title = triumph ? triumph.name : ASPECT_PAGE_WORDS.race;
  const height = triumph ? triumph.height : finishHeight;
  const heightLabel = SEASON_WORDS.stageAtHeight(height);
  const timing = triumph ? triumphTimingLine(triumph) : null;
  const summary = [title, heightLabel, triumph?.rule, timing].filter(Boolean).join(" · ");
  const edge = index === 0 ? "start" : index === stages - 1 ? "end" : "center";

  return (
    <div className="aspect-card__stage" data-open={open || undefined}>
      {showMarker && (
        <>
          <button
            type="button"
            className="aspect-card__marker"
            data-reached={done || undefined}
            data-triumph-stage={triumph?.stage}
            data-triumph-status={triumph?.status}
            data-state={triumph?.status === "unknown" ? "unknown" : undefined}
            aria-label={summary}
            aria-expanded={open}
            onClick={onToggle}
            onBlur={onClose}
          >
            <Icon name={icon} size={compact ? 11 : 13} />
          </button>
          <TriumphTooltip
            title={title}
            heightLabel={heightLabel}
            rule={triumph?.rule}
            timing={timing}
            status={triumph?.status}
            edge={edge}
          />
        </>
      )}
      <i
        className="aspect-card__pip"
        data-done={done || undefined}
        data-now={current || undefined}
        aria-hidden="true"
      />
    </div>
  );
};
