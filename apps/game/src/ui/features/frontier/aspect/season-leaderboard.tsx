import "./season-leaderboard.css";

import {
  sharedWords,
  aspectName,
  formatExact,
  formatFullAmount,
  formatShort,
  type AspectId,
} from "@bibliothecadao/types";
import type { CSSProperties, ReactNode } from "react";

import { boardRows, type GloryRoster, type GloryRow, unnamedMembers } from "@/shell/season-tab/glory-rows";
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
import { words } from "@/ui/design-system/kit/words";
import { LordName } from "../board/realm-marks";
import { RefusedVerb } from "../refused-verb";
import { WhatsNewButton, WhatsNewNote } from "../whats-new-popup";
import type { AspectEffect } from "./aspect-effects";

export interface SeasonAspect {
  aspectId: AspectId;
  rank: number;
  height: number;
  pool: number;
  own: boolean;
  altar: { charge: number; threshold: number } | null;
  effects: readonly AspectEffect[];
}

type GloryNames = "ready" | "loading" | { retry: () => void };

export interface SeasonLeaderboardProps {
  race: readonly SeasonAspect[];
  finishHeight: number;
  stages: number;
  result: { winner: string | null } | null;
  rosters: readonly { aspect: AspectId; roster: GloryRoster }[];
  ownHome: string | null;
  estimates: ReadonlyMap<string, number>;
  names: GloryNames;
  goToDeep?: { go: () => void } | { refused: Refusal };
  onVisit: (row: GloryRow) => void;
  onClose: () => void;
}

export const SeasonLeaderboard = (props: SeasonLeaderboardProps) => {
  const phone = useHudLayout() === "phone";
  return (
    <HudPage
      label={phone ? words.seasonBoard.phoneTitle : words.seasonBoard.title}
      icon="crown"
      fills
      cue={phone ? <WhatsNewButton /> : undefined}
      onClose={props.onClose}
    >
      <div data-season-board={phone ? "towers" : "lanes"} className="season-board">
        {props.result && (
          <span className="season-board__result" data-race-ended={props.result.winner === null ? "none" : "won"}>
            {props.result.winner === null ? words.aspectPage.noFinisher : words.aspectPage.won(props.result.winner)}
          </span>
        )}
        {phone ? (
          <RaceTowers {...props} />
        ) : (
          <div className="season-board__side">
            <RaceLanes {...props} />
            <SeasonNews />
          </div>
        )}
        <GloryTable
          rosters={props.rosters}
          ownHome={props.ownHome}
          estimates={props.estimates}
          names={props.names}
          onVisit={props.onVisit}
          lords={phone ? formatShort : formatFullAmount}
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
    <ol className="season-towers season-board__aspects" aria-label={words.aspectPage.race}>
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
            aria-label={words.aspectPage.height(aspect.height, finishHeight)}
          >
            <img src={aspectCardUrl(aspect.aspectId)} alt="" className="season-towers__art" />
            <img src={aspectCardUrl(aspect.aspectId)} alt="" className="season-towers__art season-towers__art--lit" />
            <span className="season-towers__fill">
              <b className="season-towers__height" data-race-height>
                {formatShort(aspect.height)}
              </b>
            </span>
            <StageNotches stages={stages} axis="bottom" />
            <span className="season-towers__medal">
              <HudPlaceMedal place={aspect.rank} size={30} below={words.seasonBoard.place(aspect.rank)} />
            </span>
          </span>
          <b className="season-towers__name season-board__aspect-name">{aspectName(aspect.aspectId)}</b>
          <span className="season-towers__altar">
            <AltarRing aspect={aspect}>
              <AspectMark aspect={aspect.aspectId} size={18} decorative />
            </AltarRing>
            <AspectEffectChips effects={aspect.effects} />
          </span>
          <AspectPool pool={aspect.pool} shown={formatShort(aspect.pool)} />
        </li>
      ))}
    </ol>
  </div>
);

const RaceLanes = ({ race, finishHeight, stages }: SeasonLeaderboardProps) => (
  <ol className="season-lanes season-board__aspects" aria-label={words.aspectPage.race}>
    {race.map((aspect) => (
      <li
        key={aspect.aspectId}
        data-aspect-id={aspect.aspectId}
        data-height={aspect.height}
        data-own={aspect.own || undefined}
        className="season-lanes__lane"
        style={aspectVariables(aspect.aspectId) as CSSProperties}
      >
        <HudPlaceMedal place={aspect.rank} size={30} below={words.seasonBoard.place(aspect.rank)} />
        <AltarRing aspect={aspect}>
          <img src={aspectCardUrl(aspect.aspectId)} alt="" className="season-lanes__art" />
        </AltarRing>
        <span className="season-lanes__track">
          <span className="season-lanes__head">
            <b className="season-board__aspect-name">{aspectName(aspect.aspectId)}</b>
            <AspectEffectChips effects={aspect.effects} />
            <AspectPool pool={aspect.pool} shown={formatFullAmount(aspect.pool)} />
          </span>
          <span
            className="season-lanes__bar"
            style={{ "--rise": share(aspect.height, finishHeight) } as CSSProperties}
            aria-label={words.aspectPage.height(aspect.height, finishHeight)}
          >
            <i className="season-lanes__fill" />
            <StageNotches stages={stages} axis="left" />
            <span className="season-lanes__height" data-race-height>
              {formatExact(aspect.height)}
            </span>
            <Icon name="hyperstructure" size={22} className="season-lanes__finish" />
          </span>
        </span>
      </li>
    ))}
  </ol>
);

const SeasonNews = () => (
  <section className="season-news" aria-label={words.app.whatsNew}>
    <span className="season-news__head">
      <Icon name="book" size={18} />
      {words.app.whatsNew}
    </span>
    <WhatsNewNote />
  </section>
);

const StageNotches = ({ stages, axis }: { stages: number; axis: "bottom" | "left" }) => (
  <span className="season-board__notches" data-axis={axis} aria-hidden>
    {Array.from({ length: stages - 1 }, (_, index) => (
      <i key={index} style={{ [axis]: `${((index + 1) / stages) * 100}%` }} />
    ))}
  </span>
);

const AspectPool = ({ pool, shown }: { pool: number; shown: string }) => (
  <span className="season-board__pool" aria-label={words.seasonBoard.pool(pool)}>
    <Icon name="lords" size={18} />
    {shown}
  </span>
);

const AltarRing = ({ aspect, children }: { aspect: SeasonAspect; children: ReactNode }) =>
  aspect.altar ? (
    <span
      className="season-altar-ring"
      data-altar-charge={aspect.altar.charge}
      style={{ "--charge": share(aspect.altar.charge, aspect.altar.threshold) } as CSSProperties}
      role="img"
      aria-label={words.seasonBoard.altarLine(aspect.altar.charge, aspect.altar.threshold)}
      data-tip={words.seasonBoard.altarLine(aspect.altar.charge, aspect.altar.threshold)}
    >
      {children}
    </span>
  ) : (
    children
  );

const AspectEffectChips = ({ effects }: { effects: readonly AspectEffect[] }) =>
  effects.length > 0 && (
    <span className="season-board__effects">
      {effects.map((effect) => (
        <span
          key={effect.name}
          className="season-board__effect"
          data-effect={effect.kind}
          role="img"
          aria-label={effect.name}
          data-tip={effect.name}
        >
          <Icon name={effect.icon} size={16} />
        </span>
      ))}
    </span>
  );

const TABLE_COLS = "2rem 1.25rem minmax(0, 1fr) 4.5rem 4.5rem";

const GloryTable = ({
  rosters,
  ownHome,
  estimates,
  names,
  onVisit,
  lords,
}: Pick<SeasonLeaderboardProps, "rosters" | "ownHome" | "estimates" | "names" | "onVisit"> & {
  lords: (amount: number) => string;
}) => {
  const unnamed = unnamedMembers(rosters);
  return (
    <section className="season-board__rows" role="table" aria-label={words.season.gloryLeaderboard}>
      <HudTableHead cols={TABLE_COLS} colsWide={TABLE_COLS}>
        <span className="text-center">{words.rank}</span>
        <span className="col-span-2">{words.seasonBoard.player}</span>
        <span className="season-board__figure">
          <Icon name="victory" size={14} />
          {words.aspectPage.glory}
        </span>
        <span className="season-board__figure">
          <Icon name="lords" size={14} />
          {sharedWords.lords}
        </span>
      </HudTableHead>
      {boardRows(rosters, ownHome).map((row) => (
        <GloryTableRow
          key={row.key}
          row={row}
          lords={lords(estimates.get(row.key) ?? 0)}
          onVisit={row.own ? undefined : () => onVisit(row)}
        />
      ))}
      {unnamed > 0 && names === "loading" && <HudSkeleton rows={Math.min(unnamed, 3)} />}
      {unnamed > 0 && typeof names === "object" && (
        <div role="alert">
          <HudEmpty
            icon="victory"
            line={words.seasonError}
            action={
              <HudButton kind="secondary" onClick={names.retry}>
                {words.tryAgain}
              </HudButton>
            }
          />
        </div>
      )}
    </section>
  );
};

const GloryTableRow = ({ row, lords, onVisit }: { row: GloryRow; lords: string; onVisit?: () => void }) => (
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
      {lords}
    </span>
  </HudTableRow>
);

const GoToDeep = ({ goToDeep }: { goToDeep: NonNullable<SeasonLeaderboardProps["goToDeep"]> }) =>
  "go" in goToDeep ? (
    <HudButton kind="primary" icon="spire" onClick={goToDeep.go}>
      {words.aspectPage.goToDeep}
    </HudButton>
  ) : (
    <RefusedVerb inline word={words.aspectPage.goToDeep} icon="spire" refusal={goToDeep.refused} />
  );

const share = (value: number, of: number) => `${Math.round(Math.min(1, Math.max(0, of > 0 ? value / of : 0)) * 100)}%`;
