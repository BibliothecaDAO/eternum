import "./season-leaderboard.css";

import { aspectName, formatShort, LORDS, type AspectId } from "@bibliothecadao/types";
import type { CSSProperties } from "react";

import {
  boardRows,
  type GloryRoster,
  type GloryRow,
  type OwnGloryRow,
  unnamedMembers,
} from "@/shell/season-tab/glory-rows";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { aspectCardUrl } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import {
  HudButton,
  HudEmpty,
  HudPage,
  HudPlaceMedal,
  HudSkeleton,
  HudTableHead,
  HudTableRow,
  HudWindowFoot,
} from "@/ui/design-system/kit/hud-elements";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import {
  ASPECT_PAGE_WORDS,
  RANK,
  SEASON_BOARD_WORDS as WORDS,
  SEASON_ERROR,
  SEASON_WORDS,
  TRY_AGAIN,
} from "@/ui/design-system/kit/words";
import { LordName } from "../board/realm-marks";
import { RefusedVerb } from "../refused-verb";

export interface SeasonAspect {
  aspectId: AspectId;
  rank: number;
  height: number;
  pool: number;
  own: boolean;
  altar: { charge: number; threshold: number } | null;
}

type GloryNames = "ready" | "loading" | { retry: () => void };

export interface SeasonLeaderboardProps {
  race: readonly SeasonAspect[];
  finishHeight: number;
  stages: number;
  result: { winner: string | null } | null;
  rosters: readonly { aspect: AspectId; roster: GloryRoster }[];
  own: OwnGloryRow | null;
  estimates: ReadonlyMap<string, number>;
  names: GloryNames;
  goToDeep?: { go: () => void } | { refused: Refusal };
  onVisit: (row: GloryRow) => void;
  onClose: () => void;
}

export const SeasonLeaderboard = (props: SeasonLeaderboardProps) => {
  const phone = useHudLayout() === "phone";
  return (
    <HudPage label={phone ? WORDS.phoneTitle : WORDS.title} icon="crown" fills onClose={props.onClose}>
      <div data-season-board={phone ? "towers" : "lanes"} className="season-board">
        {props.result && (
          <span className="season-board__result" data-race-ended={props.result.winner === null ? "none" : "won"}>
            {props.result.winner === null ? ASPECT_PAGE_WORDS.noFinisher : ASPECT_PAGE_WORDS.won(props.result.winner)}
          </span>
        )}
        {phone ? <RaceTowers {...props} /> : <RaceLanes {...props} />}
        <GloryTable
          rosters={props.rosters}
          own={props.own}
          estimates={props.estimates}
          names={props.names}
          onVisit={props.onVisit}
        />
      </div>
      {props.goToDeep && (
        <HudWindowFoot>
          <GoToDeep goToDeep={props.goToDeep} />
        </HudWindowFoot>
      )}
    </HudPage>
  );
};

const RaceTowers = ({ race, finishHeight, stages }: SeasonLeaderboardProps) => (
  <div className="season-board__race">
    <ol className="season-towers season-board__aspects" aria-label={ASPECT_PAGE_WORDS.race}>
      {race.map((aspect) => (
        <li
          key={aspect.aspectId}
          data-aspect-id={aspect.aspectId}
          data-height={aspect.height}
          data-own={aspect.own || undefined}
          className="season-towers__lane"
          style={aspectVariables(aspect.aspectId) as CSSProperties}
        >
          <span
            className="season-towers__tower"
            style={{ "--rise": share(aspect.height, finishHeight) } as CSSProperties}
            aria-label={ASPECT_PAGE_WORDS.height(aspect.height, finishHeight)}
          >
            <img src={aspectCardUrl(aspect.aspectId)} alt="" className="season-towers__art" />
            <img src={aspectCardUrl(aspect.aspectId)} alt="" className="season-towers__art season-towers__art--lit" />
            <span className="season-towers__fill">
              <b className="season-towers__height">{formatShort(aspect.height)}</b>
            </span>
            <StageNotches stages={stages} axis="bottom" />
            <span className="season-towers__medal">
              <HudPlaceMedal place={aspect.rank} size={30} below={WORDS.place(aspect.rank)} />
            </span>
          </span>
          <b className="season-towers__name season-board__aspect-name">{aspectName(aspect.aspectId)}</b>
          <AspectPool pool={aspect.pool} />
        </li>
      ))}
    </ol>
    <div className="season-altars">
      <span className="season-altars__label">{WORDS.altar}</span>
      <span className="season-altars__bars">
        {race.map((aspect) => (
          <AltarCharge key={aspect.aspectId} aspect={aspect} />
        ))}
      </span>
    </div>
  </div>
);

const RaceLanes = ({ race, finishHeight, stages }: SeasonLeaderboardProps) => (
  <ol className="season-lanes season-board__aspects" aria-label={ASPECT_PAGE_WORDS.race}>
    {race.map((aspect) => (
      <li
        key={aspect.aspectId}
        data-aspect-id={aspect.aspectId}
        data-height={aspect.height}
        data-own={aspect.own || undefined}
        className="season-lanes__lane"
        style={aspectVariables(aspect.aspectId) as CSSProperties}
      >
        <HudPlaceMedal place={aspect.rank} size={30} below={WORDS.place(aspect.rank)} />
        <span className="season-lanes__who">
          <img src={aspectCardUrl(aspect.aspectId)} alt="" className="season-lanes__art" />
          <b className="season-board__aspect-name">{aspectName(aspect.aspectId)}</b>
        </span>
        <span
          className="season-lanes__bar"
          style={{ "--rise": share(aspect.height, finishHeight) } as CSSProperties}
          aria-label={ASPECT_PAGE_WORDS.height(aspect.height, finishHeight)}
        >
          <i className="season-lanes__fill" />
          <StageNotches stages={stages} axis="left" />
          <span className="season-lanes__height">{formatShort(aspect.height)}</span>
          <Icon name="hyperstructure" size={22} className="season-lanes__finish" />
        </span>
        <AltarCharge aspect={aspect} />
        <AspectPool pool={aspect.pool} />
      </li>
    ))}
  </ol>
);

const StageNotches = ({ stages, axis }: { stages: number; axis: "bottom" | "left" }) => (
  <span className="season-board__notches" data-axis={axis} aria-hidden>
    {Array.from({ length: stages - 1 }, (_, index) => (
      <i key={index} style={{ [axis]: `${((index + 1) / stages) * 100}%` }} />
    ))}
  </span>
);

const AspectPool = ({ pool }: { pool: number }) => (
  <span className="season-board__pool" aria-label={WORDS.pool(pool)}>
    <Icon name="lords" size={18} />
    {formatShort(pool)}
  </span>
);

const AltarCharge = ({ aspect }: { aspect: SeasonAspect }) =>
  aspect.altar ? (
    <span
      className="season-altar"
      data-altar-charge={aspect.altar.charge}
      style={
        {
          ...aspectVariables(aspect.aspectId),
          "--charge": share(aspect.altar.charge, aspect.altar.threshold),
        } as CSSProperties
      }
      aria-label={`${WORDS.altar} ${WORDS.altarCharge(aspect.altar.charge, aspect.altar.threshold)}`}
      title={WORDS.altar}
    >
      <i className="season-altar__track">
        <i />
      </i>
      <span className="season-altar__value">
        {formatShort(aspect.altar.charge)}/{formatShort(aspect.altar.threshold)}
      </span>
    </span>
  ) : (
    <span />
  );

const TABLE_COLS = "2rem 1.25rem minmax(0, 1fr) 4.5rem 4.5rem";

const GloryTable = ({
  rosters,
  own,
  estimates,
  names,
  onVisit,
}: Pick<SeasonLeaderboardProps, "rosters" | "own" | "estimates" | "names" | "onVisit">) => {
  const unnamed = unnamedMembers(rosters);
  return (
    <section className="season-board__rows" role="table" aria-label={SEASON_WORDS.gloryLeaderboard}>
      <HudTableHead cols={TABLE_COLS} colsWide={TABLE_COLS}>
        <span className="text-center">{RANK}</span>
        <span className="col-span-2">{WORDS.player}</span>
        <span className="season-board__figure">
          <Icon name="victory" size={14} />
          {ASPECT_PAGE_WORDS.glory}
        </span>
        <span className="season-board__figure">
          <Icon name="lords" size={14} />
          {LORDS}
        </span>
      </HudTableHead>
      {boardRows(rosters, own).map((row) => (
        <GloryTableRow
          key={row.key}
          row={row}
          lords={estimates.get(row.key) ?? 0}
          onVisit={row.own ? undefined : () => onVisit(row)}
        />
      ))}
      {unnamed > 0 && names === "loading" && <HudSkeleton rows={Math.min(unnamed, 3)} />}
      {unnamed > 0 && typeof names === "object" && (
        <div role="alert">
          <HudEmpty
            icon="victory"
            line={SEASON_ERROR}
            action={
              <HudButton kind="secondary" onClick={names.retry}>
                {TRY_AGAIN}
              </HudButton>
            }
          />
        </div>
      )}
    </section>
  );
};

const GloryTableRow = ({ row, lords, onVisit }: { row: GloryRow; lords: number; onVisit?: () => void }) => (
  <HudTableRow cols={TABLE_COLS} colsWide={TABLE_COLS} label={`${row.rank}`} own={row.own} onClick={onVisit}>
    <span className="flex justify-center">
      <HudPlaceMedal place={row.rank} size={24} below={row.rank} />
    </span>
    {row.aspect !== undefined ? <AspectMark aspect={row.aspect} size={20} decorative /> : <span />}
    <span className="min-w-0">
      <LordName account={row.owner} aspect={row.aspect ?? null} you={row.own} sealed={row.sealed} />
    </span>
    <span className="season-board__figure" data-glory>
      {row.glory}
    </span>
    <span className="season-board__figure season-board__lords" data-lords>
      {formatShort(lords)}
    </span>
  </HudTableRow>
);

const GoToDeep = ({ goToDeep }: { goToDeep: NonNullable<SeasonLeaderboardProps["goToDeep"]> }) =>
  "go" in goToDeep ? (
    <HudButton kind="primary" icon="spire" onClick={goToDeep.go}>
      {ASPECT_PAGE_WORDS.goToDeep}
    </HudButton>
  ) : (
    <RefusedVerb inline word={ASPECT_PAGE_WORDS.goToDeep} icon="spire" refusal={goToDeep.refused} />
  );

const share = (value: number, of: number) => `${Math.round(Math.min(1, Math.max(0, of > 0 ? value / of : 0)) * 100)}%`;
