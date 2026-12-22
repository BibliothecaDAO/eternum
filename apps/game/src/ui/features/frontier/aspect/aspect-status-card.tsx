import "./aspect-status-card.css";

import { aspectName, formatExact } from "@bibliothecadao/types";
import { useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

import { type AspectCardData, type AspectStatusBadge, completedStagesOf } from "./aspect-status-model";

export const AspectStatusCard = ({ card }: { card: AspectCardData }) => {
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
      className="hyper-tile aspect-card"
      aria-label={words.aspectPage.height(card.height, card.finishHeight)}
    >
      <div className="season-aspect__head aspect-card__head">
        <span className="aspect-card__who">
          <AltarRing altar={card.altar}>
            <AspectMark aspect={card.aspectId} size={20} decorative />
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
              <i
                key={index}
                className="aspect-card__pip"
                data-done={index < completed || undefined}
                data-now={(index === completed && completed < card.stages) || undefined}
                aria-hidden="true"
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

const CardTip = ({
  title,
  aside,
  rule,
  edge,
}: {
  title: string;
  aside?: string;
  rule?: string;
  edge: "start" | "end";
}) => (
  <span className="aspect-card__tip" role="tooltip" data-edge={edge}>
    <span className="aspect-card__tip-head">
      <span className="aspect-card__tip-name">{title}</span>
      {aside && <span className="aspect-card__tip-height">{aside}</span>}
    </span>
    {rule && <span className="aspect-card__tip-rule">{rule}</span>}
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
        <CardTip
          title={words.seasonBoard.altar}
          aside={words.seasonBoard.altarCharge(altar.charge, altar.threshold)}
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
        tip={<CardTip title={badge.label} rule={badge.detail} edge="end" />}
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
