import "./aspect-status-card.css";

import { aspectName, formatExact } from "@bibliothecadao/types";
import { useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";

import type { BoonFace } from "../day/boon-face";
import type { AspectCardData } from "./aspect-status-model";

interface AspectStatusCardProps {
  card: AspectCardData;
  compact?: boolean;
}

export const AspectStatusCard = ({ card, compact = false }: AspectStatusCardProps) => {
  const name = aspectName(card.aspectId);

  return (
    <article
      data-aspect-card="shell"
      data-aspect-id={card.aspectId}
      data-own={card.own || undefined}
      data-height={card.height}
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

      <i
        className="aspect-card__rise"
        data-aspect-rise=""
        style={{ "--rise": shareOf(card.height, card.finishHeight) } as CSSProperties}
        aria-hidden="true"
      />

      <div className="season-aspect__foot aspect-card__foot">
        {card.members !== null && (
          <span className="season-aspect__members aspect-card__members">
            <Icon name="people" size={14} />
            {formatExact(card.members)}
          </span>
        )}
        {card.effects.length > 0 && <AspectBadges effects={card.effects} />}
      </div>
    </article>
  );
};

const shareOf = (value: number, whole: number): string =>
  `${Math.round((whole > 0 ? Math.min(1, Math.max(0, value / whole)) : 0) * 100)}%`;

const CardTip = ({ title, figure, edge }: { title: string; figure?: string; edge: "start" | "end" }) => (
  <span className="aspect-card__tip" role="tooltip" data-edge={edge}>
    <span className="aspect-card__tip-head">
      <span className="aspect-card__tip-name">{title}</span>
      {figure && <span className="aspect-card__tip-figure">{figure}</span>}
    </span>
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
  return (
    <Tipped
      className="aspect-card__ring"
      data-aspect-altar-bar
      data-charge={altar.charge}
      data-threshold={altar.threshold}
      style={{ "--charge": shareOf(altar.charge, altar.threshold) } as CSSProperties}
      label={words.seasonBoard.altarLine(altar.charge, altar.threshold)}
      tip={
        <CardTip
          title={words.seasonBoard.altar}
          figure={words.seasonBoard.altarCharge(altar.charge, altar.threshold)}
          edge="start"
        />
      }
    >
      {children}
    </Tipped>
  );
};

const AspectBadges = ({ effects }: { effects: readonly BoonFace[] }) => (
  <span className="aspect-card__chips" data-aspect-badges>
    {effects.map(({ effect, kind, icon, name }) => (
      <Tipped
        key={`${effect}-${kind}`}
        className="aspect-card__chip"
        data-badge-kind={effect}
        label={name}
        tip={<CardTip title={name} edge="end" />}
      >
        <Icon name={icon} size={16} />
      </Tipped>
    ))}
  </span>
);
