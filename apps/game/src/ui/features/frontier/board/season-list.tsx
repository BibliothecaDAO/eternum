import { withSelectSound } from "@/audio/sound-cues";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import {
  sharedWords,
  formatAmount,
  formatExact,
  formatMoment,
  formatShort,
  validUnixSeconds,
} from "@bibliothecadao/types";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import type { HomePaintingKind } from "@/ui/design-system/home-icons";
import {
  HudButton,
  HudPlaceMedal,
  HudChip,
  HudEmpty,
  HudPage,
  HudSkeleton,
  HudTableHead,
  HudTableRow,
} from "@/ui/design-system/kit/hud-elements";

import { TARGET_MARKS } from "../sites/site-marks";
import { RealmBadge } from "./realm-marks";
import { SITE_KINDS } from "./season-detail";
import { words } from "@/ui/design-system/kit/words";
import { type ReactNode, useState } from "react";

/** A realm's row on the list, keyed to open its detail; `label` is its name as text, for assistive technology. */
export type SeasonListRow = {
  key: string;
  rank: number;
  order: number;
  /** The realm's rank and its depth, as the board's entry gives them. */
  realm: { level: number; depth: number; hasWonder?: boolean; painting?: HomePaintingKind };
  name: ReactNode;
  label: string;
  sitesCleared: number;
  lords: number;
  own: boolean;
};

/** How many skeleton rows stand in while the season loads. */
const SKELETON_ROWS = 8;

export const SeasonList = ({
  rank,
  podium,
  rows,
  state,
  onRetry,
  onOpen,
  onClose,
  ends,
}: {
  /** The player's rank; null for a player without a realm on the list, undefined while it loads. */
  rank: number | null | undefined;
  /** The season's top prizes, each paid place and its LORDS; null while none is published, absent until known. */
  podium?: readonly SeasonPodiumPlace[] | null;
  rows: readonly SeasonListRow[];
  state: "ready" | "loading" | "failed";
  onRetry: () => void;
  onOpen: (key: string) => void;
  onClose: () => void;
  /** When the season ends, and today against its last day while it runs; undefined until the game is known. */
  ends?: { at: number; day?: number; lastDay?: number };
}) => {
  const phone = useHudLayout() === "phone";
  return (
    <HudPage
      label={words.seasonWord}
      icon="victory"
      cue={<SeasonChip rank={rank} />}
      onClose={onClose}
      bodyClassName="gap-1"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {state === "failed" ? (
          <Failed onRetry={onRetry} />
        ) : (
          <>
            {ends && <SeasonEnds {...ends} />}
            {podium !== undefined && (phone ? <FoldedPodium podium={podium} /> : <SeasonPodium podium={podium} />)}
            {state === "ready" && climbs(rows) && <ClimbLine />}
            <BoardHead />
            {state === "loading" ? (
              <HudSkeleton rows={SKELETON_ROWS} />
            ) : (
              rows.map((row) => <ListRow key={row.key} row={row} onOpen={onOpen} />)
            )}
          </>
        )}
      </div>
    </HudPage>
  );
};

/** When the season ends, and today against its last day: "Season ends 31 Oct 21:40 · Day 10 of 14". */
const SeasonEnds = ({ at, day, lastDay }: { at: number; day?: number; lastDay?: number }) => {
  const validAt = validUnixSeconds(at);
  if (validAt === null) return null;
  return (
    <p className="shrink-0 text-hud-label tabular-nums text-hud-muted">
      {[
        words.seasonEnds(formatMoment(validAt)),
        day !== undefined && lastDay !== undefined && words.dayOfSeason(formatAmount(day), formatAmount(lastDay)),
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
};

/** Rank, the realm's rank and depth, name, sites cleared (what ranks) and LORDS: the head and rows share these columns. */
const COLS = "2.25rem 1.75rem minmax(0, 1fr) 3rem 3.5rem";

/** One realm on the list, a row of the sheet's table that opens its detail; the player's own carries the chosen bar. */
const ListRow = ({ row, onOpen }: { row: SeasonListRow; onOpen: (key: string) => void }) => (
  <HudTableRow cols={COLS} label={`#${row.rank} ${row.label}`} own={row.own} onClick={() => onOpen(row.key)}>
    <RankCell rank={row.rank} />
    <RealmBadge
      level={row.realm.level}
      depth={row.realm.depth}
      hasWonder={row.realm.hasWonder}
      painting={row.realm.painting}
    />
    <span className="min-w-0 truncate">{row.name}</span>
    <span className="text-right tabular-nums">{formatAmount(row.sitesCleared)}</span>
    <span className="text-right tabular-nums">{formatAmount(row.lords)}</span>
  </HudTableRow>
);

/** The player has a row and stands off the podium, or has cleared nothing yet: the board says how to climb. */
const climbs = (rows: readonly SeasonListRow[]): boolean => {
  const own = rows.find((row) => row.own);
  return own !== undefined && (own.rank > PODIUM_PLACES || own.sitesCleared === 0);
};
const PODIUM_PLACES = 3;

/** How to climb, over the board: clear sites with the armies, each kind by its painting and Frontier name. */
const ClimbLine = () => (
  <div data-climb className="flex shrink-0 flex-col gap-1 py-1 text-hud-body text-hud-ink">
    <span className="flex items-center gap-1.5">
      <SemanticIcon name="flag" size={20} />
      {words.seasonClimb.climb}
    </span>
    <span className="flex flex-wrap gap-1.5 pl-6">
      {SITE_KINDS.map((kind) => (
        <HudChip key={kind} icons={[TARGET_MARKS[kind].icon]}>
          {TARGET_MARKS[kind].word}
        </HudChip>
      ))}
    </span>
  </div>
);

/**
 * Each column's name over it, as Blitz's standings name theirs: Rank, the realm (its rank and depth, and name), Sites cleared
 * (what ranks) and LORDS. Sites' tooltip says how the board ranks; LORDS' gives its full name. It stays on top while the rows
 * scroll under it.
 */
const BoardHead = () => (
  <HudTableHead cols={COLS}>
    <span className="text-center">{words.rank}</span>
    <span className="col-span-2">{words.realm}</span>
    <span className="text-right" data-tip={words.seasonClimb.rule}>
      {words.sites}
    </span>
    <span className="text-right" data-tip={words.lordsEarned}>
      {sharedWords.lords}
    </span>
  </HudTableHead>
);

const rankShown = (rank: number | undefined) => (rank === undefined ? sharedWords.unknown : `#${rank}`);

const SeasonChip = ({ rank }: { rank: number | null | undefined }) => {
  if (rank === null) return null;
  return (
    <span role="img" aria-label={`${words.seasonWord} ${rankShown(rank)}`} className="inline-flex shrink-0">
      <HudChip>
        <SemanticIcon name="victory" size={16} />
        <span className="tabular-nums">{rankShown(rank)}</span>
      </HudChip>
    </span>
  );
};

/** A prize place on the podium: its LORDS, and who holds it by name, or why no one does (PodiumHolder). */
export type SeasonPodiumPlace = { place: number; lords: number; holder: { name: ReactNode } | "open" | "awarding" };

/** Second, first and third, the first raised; any further place after them. */
const podiumOrder = (places: readonly SeasonPodiumPlace[]) =>
  [places[1], places[0], ...places.slice(2)].filter((place): place is SeasonPodiumPlace => place !== undefined);

/**
 * The season's top prizes over the board (the owner's pick A, 30 October 2026: "A is great I think for the top
 * prizes"): a tile per prize place, its medal, its LORDS and who holds it, or why no one does yet. While no pool is
 * published, the medals stand with "—" and say so.
 */
const SeasonPodium = ({ podium }: { podium: readonly SeasonPodiumPlace[] | null }) => {
  if (podium?.length === 0) return null;
  const places = prizePlaces(podium);
  return (
    <ol aria-label={words.seasonPrizes} className="my-1 grid shrink-0 grid-cols-3 items-end gap-1.5">
      {podiumOrder(places).map(({ place, lords, holder }) => (
        <li
          key={place}
          data-place={place}
          className={cn(
            "flex min-w-0 flex-col items-center gap-1 rounded-md border border-hud-line bg-hud-well px-1 py-2",
            place === 1 && "py-3",
          )}
        >
          <HudPlaceMedal place={place} size={place === 1 ? 30 : 24} below={`#${place}`} />
          <span className="inline-flex items-center gap-1 text-hud-strong tabular-nums text-hud-gold">
            <SemanticIcon name="lords" size={16} />
            {prizeShown(lords, formatExact)}
          </span>
          {podium !== null && <PrizeHolder holder={holder} />}
        </li>
      ))}
      {podium === null && (
        <li className="col-span-3 text-center text-hud-label text-hud-muted">{words.poolNotPublished}</li>
      )}
    </ol>
  );
};

/** The prize places shown: the season's, or its first three standing with "—" while no pool is published. */
const prizePlaces = (podium: readonly SeasonPodiumPlace[] | null): readonly SeasonPodiumPlace[] =>
  podium ?? [1, 2, 3].map((place) => ({ place, lords: Number.NaN, holder: "open" as const }));

const prizeShown = (lords: number, format: (lords: number) => string) =>
  Number.isNaN(lords) ? sharedWords.unknown : format(lords);

/** Who holds a prize place by name, or why no one does yet. */
const PrizeHolder = ({ holder }: { holder: SeasonPodiumPlace["holder"] }) => (
  <span
    className={cn("max-w-full truncate text-hud-label", typeof holder === "string" ? "text-hud-muted" : "text-hud-ink")}
  >
    {typeof holder === "string" ? words.prizeUnheld[holder] : holder.name}
  </span>
);

/**
 * The podium folded into one line on a phone, first place first: each place's medal, its LORDS and who holds it. A press
 * opens the podium under it, and another folds it again.
 */
const FoldedPodium = ({ podium }: { podium: readonly SeasonPodiumPlace[] | null }) => {
  const [open, setOpen] = useState(false);
  if (podium?.length === 0) return null;
  return (
    <div className="shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-label={words.seasonPrizes}
        onClick={withSelectSound(() => setOpen(!open))}
        className="my-1 flex w-full items-center gap-1.5 rounded-md border border-hud-line bg-hud-well px-2 py-1.5"
      >
        <span className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
          {prizePlaces(podium).map(({ place, lords, holder }) => (
            <span key={place} data-place={place} className="flex min-w-0 items-center gap-1">
              <HudPlaceMedal place={place} size={18} below={`#${place}`} />
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span className="inline-flex items-center gap-0.5 text-hud-label tabular-nums text-hud-gold">
                  <SemanticIcon name="lords" size={12} />
                  {prizeShown(lords, formatShort)}
                </span>
                {podium !== null && <PrizeHolder holder={holder} />}
              </span>
            </span>
          ))}
        </span>
        <SemanticIcon name="chevron-down" size={16} className={cn("shrink-0", open && "rotate-180")} />
      </button>
      {open && <SeasonPodium podium={podium} />}
    </div>
  );
};

/** A row's rank: a medal for the first three places, the number below them. */
const RankCell = ({ rank }: { rank: number }) => {
  return (
    <span className="flex justify-center tabular-nums">
      <HudPlaceMedal place={rank} below={formatAmount(rank)} />
    </span>
  );
};

/** What failed, by name, with Try again on the card itself. */
const Failed = ({ onRetry }: { onRetry: () => void }) => (
  <div role="alert">
    <HudEmpty
      icon="victory"
      line={words.seasonError}
      action={
        <HudButton kind="secondary" onClick={onRetry}>
          {words.tryAgain}
        </HudButton>
      }
    />
  </div>
);
