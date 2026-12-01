import "./season-leaderboard.css";

import { aspectName, aspects, formatCount, formatExact, formatShort, type AspectId } from "@bibliothecadao/types";
import { useState, type CSSProperties, type ReactNode } from "react";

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
import { Icon } from "@/ui/design-system/icon";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import {
  HudButton,
  HudChip,
  HudEmpty,
  HudMeter,
  HudPage,
  HudPlaceMedal,
  HudSkeleton,
  HudTableHead,
  HudTableRow,
  HudTabs,
} from "@/ui/design-system/kit/hud-elements";
import { OrderEmblem } from "@/ui/design-system/kit/order-emblem";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import {
  ASPECT_PAGE_WORDS,
  PLAY_WORDS,
  RANK,
  SEASON_BOARD_WORDS as WORDS,
  SEASON_ERROR,
  SEASON_WORDS,
  TRY_AGAIN,
} from "@/ui/design-system/kit/words";
import { LordName } from "../board/realm-marks";
import { RefusedVerb } from "../refused-verb";
import { AspectStatusCard, TriumphTooltip } from "./aspect-status-card";
import {
  TRIUMPH_ICONS,
  triumphTimingLine,
  type AspectStatusBadge,
  type AspectTriumphChip,
} from "./aspect-status-model";

export interface SeasonAspect {
  aspectId: AspectId;
  rank: number;
  height: number;
  stage: number;
  pool: number;
  members: number;
  own: boolean;
  altar?: { charge: number; threshold: number } | null;
  baneState?: "known" | "unknown";
  badges?: readonly AspectStatusBadge[];
  triumphs?: readonly AspectTriumphChip[];
}

export interface SeasonStanding {
  realm: string;
  aspectId: AspectId;
  aspectRank: number;
  order: { orderId: number; orderName: string } | null;
  glory: number;
  gloryRank: number | null;
  shares: boolean;
  pool: number;
  share: number;
  stage: number;
  triumphs: readonly { stage: keyof typeof ASPECT_PAGE_WORDS.triumph; day: number | null }[];
  triumphDetails?: readonly AspectTriumphChip[];
  altar: { charge: number; threshold: number } | null;
}

type GloryNames = "ready" | "loading" | { retry: () => void };

export interface SeasonLeaderboardProps {
  day?: { day: number; lastDay: number };
  players: number;
  race: readonly SeasonAspect[];
  finishHeight: number;
  stages: number;
  result: { winner: string | null } | null;
  rosters: readonly { aspect: AspectId; roster: GloryRoster }[];
  own: OwnGloryRow | null;
  standing: SeasonStanding | null;
  names: GloryNames;
  invite?: ReactNode;
  goToDeep?: { go: () => void } | { refused: Refusal };
  onClose: () => void;
}

const COLS = "2rem 1.25rem minmax(0, 1fr) 4rem";
const COLS_WIDE = "2.25rem 1.5rem minmax(0, 1fr) minmax(0, 7.5rem) 4.5rem";

export const SeasonLeaderboard = (props: SeasonLeaderboardProps) => {
  const [tab, setTab] = useState<AspectId | 0>(0);
  const [standingShown, setStandingShown] = useState(false);
  const phone = useHudLayout() === "phone";
  const { day, players, standing, onClose } = props;
  return (
    <HudPage
      label={phone ? WORDS.phoneTitle : WORDS.title}
      icon="crown"
      fills
      cue={
        <span className="season-board__cue">
          {day && <HudChip icons={["hourglass"]}>{WORDS.day(day.day, day.lastDay)}</HudChip>}
          {!phone && <HudChip icons={["people"]}>{formatCount(players, PLAY_WORDS.player)}</HudChip>}
          {!phone && <span className="season-board__rule">{WORDS.poolRule}</span>}
        </span>
      }
      onClose={onClose}
    >
      <div data-season-board className="season-board" data-standing={standingShown || undefined}>
        {props.result && (
          <span className="season-board__result" data-race-ended={props.result.winner === null ? "none" : "won"}>
            {props.result.winner === null ? ASPECT_PAGE_WORDS.noFinisher : ASPECT_PAGE_WORDS.won(props.result.winner)}
          </span>
        )}
        <div className="season-board__bento" data-has-standing={standing ? "" : undefined}>
          <AspectLedger
            race={props.race}
            finishHeight={props.finishHeight}
            stages={props.stages}
            phone={phone}
            onSelectAspect={(aspectId) => setTab((current) => (current === aspectId ? 0 : aspectId))}
          />
          <section className="season-board__glory" aria-label={SEASON_WORDS.gloryLeaderboard}>
            <div className="season-board__tabs">
              <HudTabs<AspectId | 0>
                value={tab}
                onChange={setTab}
                tabs={[
                  { key: 0, label: SEASON_WORDS.allPlayers },
                  ...aspects.map(({ id, name }) =>
                    phone
                      ? { key: id, ariaLabel: name, title: name, icon: aspectMeaning(id) }
                      : { key: id, label: name, icon: aspectMeaning(id) },
                  ),
                ]}
              />
              {standing && (
                <span className="season-board__standing-tab">
                  <HudButton
                    kind="secondary"
                    size="sm"
                    aria-pressed={standingShown}
                    onClick={() => setStandingShown((shown) => !shown)}
                  >
                    {WORDS.standing}
                  </HudButton>
                </span>
              )}
            </div>
            <GloryBoard rosters={props.rosters} tab={tab} own={props.own} names={props.names} />
          </section>
          {standing && (
            <Standing standing={standing} invite={props.invite} goToDeep={props.goToDeep} stages={props.stages} />
          )}
        </div>
        {standing && standing.gloryRank !== null && (
          <PhoneFoot standing={standing} rank={standing.gloryRank} goToDeep={props.goToDeep} />
        )}
      </div>
    </HudPage>
  );
};

const AspectLedger = ({
  race,
  finishHeight,
  stages,
  phone,
  onSelectAspect,
}: {
  race: readonly SeasonAspect[];
  finishHeight: number;
  stages: number;
  phone: boolean;
  onSelectAspect: (aspectId: AspectId) => void;
}) => (
  <ol className="season-board__aspects" aria-label={ASPECT_PAGE_WORDS.race}>
    {race.map((aspect) => (
      <li key={aspect.aspectId} className="season-board__aspect-item">
        <AspectStatusCard
          surface="hud"
          phone={phone}
          onSelect={phone ? undefined : () => onSelectAspect(aspect.aspectId)}
          card={{
            aspectId: aspect.aspectId,
            rank: aspect.rank,
            height: aspect.height,
            finishHeight,
            stage: aspect.stage,
            stages,
            members: aspect.members,
            pool: aspect.pool,
            own: aspect.own,
            altar: aspect.altar ?? null,
            baneState: aspect.baneState,
            badges: aspect.badges ?? [],
            triumphs: aspect.triumphs ?? [],
          }}
        />
      </li>
    ))}
  </ol>
);

const GloryBoard = ({
  rosters,
  tab,
  own,
  names,
}: {
  rosters: readonly { aspect: AspectId; roster: GloryRoster }[];
  tab: AspectId | 0;
  own: OwnGloryRow | null;
  names: GloryNames;
}) => {
  const shown = tab === 0 ? rosters : rosters.filter((entry) => entry.aspect === tab);
  if (tab !== 0 && shown.every(({ roster }) => roster.total === 0))
    return <span className="season-board__empty">{SEASON_WORDS.aspectRosterEmpty(aspectName(tab))}</span>;
  const unnamed = unnamedMembers(shown);
  const rows = boardRows(rosters, tab, own);
  return (
    <div className="season-board__rows" role="table" aria-label={SEASON_WORDS.gloryLeaderboard}>
      <HudTableHead cols={COLS} colsWide={COLS_WIDE}>
        <span className="text-center">{RANK}</span>
        <span className="col-span-2">{WORDS.player}</span>
        <span className="season-row__order">{WORDS.order}</span>
        <span className="text-right">{ASPECT_PAGE_WORDS.glory}</span>
      </HudTableHead>
      {rows.map((row) => (
        <GloryTableRow key={row.key} row={row} />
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
    </div>
  );
};

const GloryTableRow = ({ row }: { row: GloryRow }) => (
  <HudTableRow cols={COLS} colsWide={COLS_WIDE} label={`${row.rank}`} own={row.own}>
    <span className="flex justify-center">
      <HudPlaceMedal place={row.rank} size={24} below={row.rank} />
    </span>
    {row.aspect !== undefined ? <AspectMark aspect={row.aspect} size={20} decorative /> : <span />}
    <span className="min-w-0">
      <LordName account={row.owner} aspect={row.aspect ?? null} you={row.own} sealed={row.sealed} />
    </span>
    <span className="season-row__order">
      {row.order && (
        <>
          <OrderEmblem order={row.order.orderId} size={15} />
          <span className="truncate">{row.order.orderName}</span>
        </>
      )}
    </span>
    <span className="season-row__glory">
      <Icon name="victory" size={16} />
      {row.glory}
      <span className="sr-only">{` ${ASPECT_PAGE_WORDS.glory}`}</span>
    </span>
  </HudTableRow>
);

const Standing = ({
  standing,
  invite,
  goToDeep,
  stages,
}: {
  standing: SeasonStanding;
  invite?: ReactNode;
  goToDeep?: SeasonLeaderboardProps["goToDeep"];
  stages: number;
}) => {
  const [openStage, setOpenStage] = useState<number | null>(null);
  const detailsByStage = new Map((standing.triumphDetails ?? []).map((item) => [item.stage, item]));
  return (
    <aside
      data-season-standing
      data-glory={standing.glory}
      className="season-standing"
      aria-label={SEASON_WORDS.yourStanding}
      style={aspectVariables(standing.aspectId) as CSSProperties}
    >
      <span className="season-standing__label">{SEASON_WORDS.yourStanding}</span>
      <span className="season-standing__who">
        <AspectMark aspect={standing.aspectId} size={36} decorative />
        <span className="flex min-w-0 flex-col">
          <b className="season-standing__realm">{standing.realm}</b>
          <span className="season-standing__aspect">
            {WORDS.aspectPlace(aspectName(standing.aspectId), standing.aspectRank)}
            {standing.order && (
              <span className="inline-flex items-center gap-1">
                <OrderEmblem order={standing.order.orderId} size={14} />
                {standing.order.orderName}
              </span>
            )}
          </span>
        </span>
      </span>
      <span className="season-standing__tiles">
        <span className="season-standing__tile">
          <b>
            <Icon name="crown" size={18} />
            {formatExact(standing.glory)}
          </b>
          {standing.gloryRank !== null && <span>{WORDS.yourGlory(standing.gloryRank)}</span>}
          <span data-tone={standing.shares ? "good" : undefined}>{WORDS.qualifies}</span>
        </span>
        <span className="season-standing__tile">
          <b>
            <Icon name="lords" size={18} />
            {formatShort(standing.pool)}
          </b>
          <span>{WORDS.aspectPool(aspectName(standing.aspectId))}</span>
          <span data-tone="good">{WORDS.yourShare(standing.share)}</span>
        </span>
      </span>
      <span className="season-standing__label">{WORDS.triumphs(standing.stage, stages)}</span>
      <span className="season-standing__triumphs">
        {standing.triumphs.map(({ stage, day }, index) => {
          const detail = detailsByStage.get(stage);
          const timing = detail ? triumphTimingLine(detail) : null;
          const label = [ASPECT_PAGE_WORDS.triumph[stage], detail?.rule, timing].filter(Boolean).join(" · ");
          const open = openStage === stage;
          const edge = index === 0 ? "start" : index === standing.triumphs.length - 1 ? "end" : "center";
          return (
            <span key={stage} className="season-triumph-wrap" data-open={open || undefined}>
              <button
                type="button"
                className="season-triumph"
                data-won={day !== null || undefined}
                data-triumph-status={detail?.status}
                data-state={detail?.status === "unknown" ? "unknown" : undefined}
                aria-label={label}
                aria-expanded={open}
                onClick={() => setOpenStage((cur) => (cur === stage ? null : stage))}
                onBlur={() => setOpenStage((cur) => (cur === stage ? null : cur))}
              >
                <Icon name={TRIUMPH_ICONS[stage]} size={18} />
                <span>{ASPECT_PAGE_WORDS.triumph[stage]}</span>
              </button>
              <TriumphTooltip
                title={ASPECT_PAGE_WORDS.triumph[stage]}
                heightLabel={detail ? SEASON_WORDS.stageAtHeight(detail.height) : undefined}
                rule={detail?.rule}
                timing={timing}
                status={detail?.status}
                edge={edge}
              />
            </span>
          );
        })}
      </span>
      {standing.altar && (
        <span className="season-standing__altar" data-charge={standing.altar.charge}>
          <span className="season-standing__altar-line">
            <span>{WORDS.altar}</span>
            <b>{WORDS.altarCharge(standing.altar.charge, standing.altar.threshold)}</b>
          </span>
          <HudMeter label={WORDS.altar} share={standing.altar.charge / standing.altar.threshold} />
        </span>
      )}
      <span className="season-standing__actions">
        {goToDeep && <GoToDeep goToDeep={goToDeep} />}
        {invite}
      </span>
    </aside>
  );
};

const GoToDeep = ({
  goToDeep,
  short = false,
}: {
  goToDeep: NonNullable<SeasonLeaderboardProps["goToDeep"]>;
  short?: boolean;
}) =>
  "go" in goToDeep ? (
    <HudButton kind="primary" icon="spire" onClick={goToDeep.go}>
      {short ? WORDS.deep : ASPECT_PAGE_WORDS.goToDeep}
    </HudButton>
  ) : (
    <RefusedVerb
      inline
      word={short ? WORDS.deep : ASPECT_PAGE_WORDS.goToDeep}
      icon="spire"
      refusal={goToDeep.refused}
    />
  );

const PhoneFoot = ({
  standing,
  rank,
  goToDeep,
}: {
  standing: SeasonStanding;
  rank: number;
  goToDeep?: SeasonLeaderboardProps["goToDeep"];
}) => (
  <div className="season-board__phone-foot">
    <AspectMark aspect={standing.aspectId} size={22} decorative />
    <span className="flex min-w-0 flex-1 flex-col">
      <b className="truncate">{WORDS.footer(rank, standing.realm, standing.glory)}</b>
      <span className="truncate">{WORDS.footerPool(standing.pool, standing.share)}</span>
    </span>
    {goToDeep && <GoToDeep goToDeep={goToDeep} short />}
  </div>
);
