import { formatAmount, formatRate } from "@bibliothecadao/types";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudChip, HudMeter, HudPanel } from "@/ui/design-system/kit/hud-elements";
import { HUD_TONE, type Tone } from "@/ui/design-system/kit/tone";
import { words } from "@/ui/design-system/kit/words";

import { BaneFigure, BaneLine } from "../day/bane-mark";
import { FullIn } from "../full-in";
import { nearFullShare } from "../realm-stores";
import { FRONTIER_STORES, type MadeStore, type SpentAt } from "../stores";

export type StoreMaker = { line: string; castle?: boolean };

export type StoreLine = {
  kind: MadeStore;
  perHour: number | undefined;
  castleOnly?: boolean;
  level?: number;
  held: number | undefined;
  limit: number | undefined;
  filled?: number;
  tone: Tone;
  /** Seconds until it is full; 0 when full, undefined while the limit or the rate is unknown. */
  fullIn: number | undefined;
  /** No building makes it: Build is the way. */
  noBuilding: boolean;
  /** What makes the rate, one line each, adding up to it: the buildings standing and what each makes, the castle's. */
  makers?: readonly StoreMaker[];
};

export const StoreCard = ({
  line,
  onSpend,
  onBuild,
}: {
  line: StoreLine;
  onSpend: (at: SpentAt) => void;
  onBuild: () => void;
}) => {
  const filled = line.filled ?? line.held;
  const full = line.limit !== undefined && filled !== undefined && filled >= line.limit;
  const {
    icon,
    word,
    made: { spentAt },
  } = FRONTIER_STORES[line.kind];
  return (
    <HudPanel label={word} collapsible={false} className="pointer-events-auto" bodyClassName="flex flex-col gap-1.5">
      <span data-store-card={line.kind} className="flex items-center gap-2">
        <Icon name={icon} size={28} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* What the store asks for rides on its word's line, so the rate's line has the card's width for both sides. */}
          <span className="flex items-center justify-between gap-2">
            <span className="text-hud-label text-hud-muted">{word}</span>
            <StoreAsk line={line} full={full} spentAt={spentAt} onSpend={onSpend} onBuild={onBuild} />
          </span>
          <span className={`flex items-center gap-2 whitespace-nowrap tabular-nums ${full ? "text-hud-bad" : ""}`}>
            {full ? (
              formatRate(0)
            ) : (
              <BaneFigure figure="Worker" altered={!line.castleOnly}>
                {formatRate(line.perHour === undefined ? undefined : line.perHour / 3600)}
              </BaneFigure>
            )}
            {line.level !== undefined && line.level > 0 && (
              <span className="text-hud-label text-hud-muted">{words.researchTree.level(line.level)}</span>
            )}
          </span>
        </span>
      </span>
      {line.makers && line.makers.length > 0 && (
        <ul aria-label={words.madeBy} className="flex flex-col text-hud-label tabular-nums text-hud-muted">
          {line.makers.map((maker) => (
            <li key={maker.line}>
              <BaneFigure figure="Worker" altered={!maker.castle}>
                {maker.line}
              </BaneFigure>
            </li>
          ))}
        </ul>
      )}
      {!full && !line.castleOnly && <BaneLine figure="Worker" />}
      {line.limit !== undefined && (
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1">
            <HudMeter
              share={filled === undefined || line.limit <= 0 ? 0 : filled / line.limit}
              tone={HUD_TONE[line.tone]}
              label={word}
            />
          </span>
          <span className="whitespace-nowrap text-hud-label tabular-nums">
            {formatAmount(line.held)}
            {line.held !== line.limit && ` / ${formatAmount(line.limit)}`}
          </span>
        </span>
      )}
    </HudPanel>
  );
};

/** What a store asks of the player: when it fills, Build for one no building makes, or Full with where it is spent. */
const StoreAsk = ({
  line,
  full,
  spentAt,
  onSpend,
  onBuild,
}: {
  line: StoreLine;
  full: boolean;
  spentAt: SpentAt;
  onSpend: (at: SpentAt) => void;
  onBuild: () => void;
}) => {
  if (full)
    return (
      <span className="flex items-center gap-2">
        <HudChip tone="bad">{words.full}</HudChip>
        <HudButton
          kind="secondary"
          size="sm"
          icon={spentAt === "realm" ? "realm" : undefined}
          onClick={() => onSpend(spentAt)}
        >
          {spentAt === "realm" ? words.realm : words.deployWord}
        </HudButton>
      </span>
    );
  if (line.noBuilding)
    return (
      <HudButton kind="secondary" size="sm" onClick={onBuild}>
        {words.build}
      </HudButton>
    );
  if (line.fullIn === undefined) return null;
  const share = line.tone === "amber" ? nearFullShare(line.filled ?? line.held, line.limit) : undefined;
  return <FullIn seconds={line.fullIn} tone={share !== undefined ? "warn" : undefined} share={share} />;
};
