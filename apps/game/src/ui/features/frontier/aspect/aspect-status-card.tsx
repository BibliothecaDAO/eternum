import { withSelectSound } from "@/audio/sound-cues";
import "./aspect-status-card.css";

import { aspectName, formatExact } from "@bibliothecadao/types";
import { useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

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
  compact?: boolean;
}

export const AspectStatusCard = ({ card, compact = false }: AspectStatusCardProps) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const completed = completedStagesOf(card.height, card.finishHeight, card.stages);
  const name = aspectName(card.aspectId);
  const unknownStatus = card.baneState === "unknown" || card.triumphs.some((triumph) => triumph.status === "unknown");

  return (
    <article
      data-aspect-card="shell"
      data-aspect-id={card.aspectId}
      data-stage={completed}
      data-own={card.own || undefined}
      data-height={card.height}
      data-bane-state={card.baneState}
      style={aspectVariables(card.aspectId) as CSSProperties}
      className={
        compact
          ? "hyper-tile hyper-tile--compact aspect-card aspect-card--shell aspect-card--compact"
          : "hyper-tile aspect-card aspect-card--shell"
      }
      aria-label={words.aspectPage.height(card.height, card.finishHeight)}
    >
      <div className="season-aspect__head aspect-card__head">
        <span className="aspect-card__who">
          <AltarRing altar={card.altar}>
            <AspectMark aspect={card.aspectId} size={compact ? 20 : 24} decorative />
          </AltarRing>
          <span className="season-aspect__name aspect-card__name">{name}</span>
        </span>
        <span className="aspect-card__bar-meta">
          <b className="aspect-card__count">{formatExact(card.height)}</b>
        </span>
      </div>

      <div className="aspect-card__bars">
        <div className="aspect-card__race">
          <div
            className="season-aspect__stages aspect-card__pips"
            data-stage-triumphs
            aria-label={words.aspectPage.stage(card.stage, card.stages)}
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
      </div>

      <div className="season-aspect__foot aspect-card__foot">
        {card.members !== null && (
          <span className="season-aspect__members aspect-card__members">
            <Icon name="people" size={14} />
            {formatExact(card.members)}
          </span>
        )}
        {(card.badges.length > 0 || unknownStatus) && (
          <AspectBadges badges={card.badges} unknownStatus={unknownStatus} />
        )}
      </div>
    </article>
  );
};

const TriumphTooltip = ({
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

const Tipped = ({
  label,
  tip,
  children,
  ...button
}: { label: string; tip: ReactNode; children: ReactNode } & Omit<
  ComponentProps<"button">,
  "aria-label" | "children"
>) => {
  const [open, setOpen] = useState(false);
  return (
    <span className="aspect-card__tipped" data-open={open || undefined}>
      <button
        {...button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        onBlur={() => setOpen(false)}
      >
        {children}
      </button>
      {tip}
    </span>
  );
};

const AltarRing = ({ altar, children }: { altar: AspectCardData["altar"]; children: ReactNode }) => {
  if (!altar) return children;
  const share = altar.threshold > 0 ? Math.min(1, Math.max(0, altar.charge / altar.threshold)) : 0;
  return (
    <Tipped
      className="aspect-card__ring"
      data-aspect-bane-bar
      data-charge={altar.charge}
      data-threshold={altar.threshold}
      style={{ "--charge": `${Math.round(share * 100)}%` } as CSSProperties}
      label={words.seasonBoard.altarLine(altar.charge, altar.threshold)}
      tip={
        <TriumphTooltip
          title={words.seasonBoard.altar}
          heightLabel={words.seasonBoard.altarCharge(altar.charge, altar.threshold)}
          edge="start"
        />
      }
    >
      {children}
    </Tipped>
  );
};

const AspectBadges = ({ badges, unknownStatus }: { badges: readonly AspectStatusBadge[]; unknownStatus: boolean }) => (
  <span className="aspect-card__chips" data-aspect-badges>
    {badges.map((badge, index) => (
      <Tipped
        key={`${badge.kind}-${index}`}
        className="aspect-card__chip"
        data-badge-kind={badge.kind}
        label={badge.label}
        tip={<TriumphTooltip title={badge.label} rule={badge.detail} edge="end" />}
      >
        <Icon name={badge.icon} size={16} />
      </Tipped>
    ))}
    {unknownStatus && (
      <span
        className="aspect-card__chip"
        data-state="unknown"
        aria-busy="true"
        aria-label={words.triumph.statusLoading}
      />
    )}
  </span>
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
  const title = triumph ? triumph.name : words.aspectPage.race;
  const height = triumph ? triumph.height : finishHeight;
  const heightLabel = words.season.stageAtHeight(height);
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
            onClick={withSelectSound(onToggle)}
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
