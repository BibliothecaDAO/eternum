import { aspectName, formatAmount, formatExact, formatShort, type AspectId } from "@bibliothecadao/types";
import type { CSSProperties, ReactNode } from "react";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudAspectName } from "@/ui/design-system/kit/hud-elements";
import { PlayerName } from "@/ui/design-system/kit/player-name";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { words } from "@/ui/design-system/kit/words";

import { type AspectSeasonGame, gameRefOf } from "../herald";
import { Loading } from "../loading";
import { aspectRaceStandings, seasonDaysOf, seasonEnded, seasonPlayerAspect, seasonTitle } from "../season";
import { CardTile } from "../share/card-tile";
import { AspectBurst } from "./aspect-burst";
import {
  type Deed,
  deedsOf,
  hasDeeds,
  type RaceChampion,
  type RaceHome,
  useRaceChampions,
  useRaceHome,
  useSeasonTotals,
} from "./race-home";
import { shareLine } from "./results-link";
import { Card, PlaceCard, RecapStage, SitesCard } from "./season-recap";

export const SeasonRaceRecap = ({
  game,
  actions,
  withdraw,
  cover = false,
}: {
  game: AspectSeasonGame;
  actions: (posts: boolean) => ReactNode;
  withdraw?: ReactNode;
  cover?: boolean;
}) => {
  const read = useRaceHome(game);
  const { winner } = aspectRaceStandings(game.aspect_race, game.aspect_members ?? null);
  const home = read.state === "read" && hasDeeds(read.home) ? read.home : null;
  const title = seasonTitle(game);
  const result = winner ? words.aspectPage.won(winner.name) : words.aspectPage.noFinisher;
  return (
    <RecapStage
      label={title}
      heading={
        winner ? (
          <span className="season-recap__winner">
            <AspectBurst aspect={winner.id} size={56} player={seasonPlayerAspect(game)} />
            {result}
          </span>
        ) : (
          result
        )
      }
      ended={seasonEnded(game)}
      title={title}
      gameRef={gameRefOf(game)}
      actions={actions(home !== null)}
      withdraw={withdraw}
      cover={cover}
      deck={
        home
          ? {
              cards: (
                <>
                  <RacePlace home={home} winner={winner} />
                  <AspectPodium game={game} own={home.aspect} />
                  <SitesCard sites={home.sites} depth={home.deepest} />
                  <SeasonDeeds home={home} />
                </>
              ),
              line: home.glory > 0 ? shareLine(title, home.rank, aspectField(home)) : `${title} · ${result}`,
              drawnFrom: [game, home],
              seasonRead: true,
              players: [home.player],
            }
          : null
      }
    >
      {read.state === "reading" && <Loading />}
      {read.state === "failed" && (
        <div className="self-center">
          <ServiceFailure service="results" error={read.error} retry={read.retry} />
        </div>
      )}
      {(read.state === "none" || read.state === "read") && <SeasonOverview game={game} />}
    </RecapStage>
  );
};

const aspectField = (home: RaceHome): string =>
  words.recap.ofAspectRealms(formatAmount(home.members), aspectName(home.aspect));

const RacePlace = ({ home, winner }: { home: RaceHome; winner: { id: AspectId; name: string } | null }) => {
  const own = {
    player: home.player,
    aspect: home.aspect,
    lords: home.lords > 0 ? formatExact(home.lords) : null,
  };
  if (home.glory > 0)
    return (
      <PlaceCard
        {...own}
        mark={<AspectMark aspect={home.aspect} size={56} decorative />}
        rank={home.rank}
        field={aspectField(home)}
      />
    );
  return (
    <PlaceCard
      {...own}
      mark={<LargeAspectMark aspect={home.aspect} />}
      rank={null}
      field={words.seasonReward.youPlayedFor(aspectName(home.aspect))}
      winner={winner && <SeasonWonBy aspect={winner.id} name={winner.name} />}
    />
  );
};

const LargeAspectMark = ({ aspect }: { aspect: AspectId }) => (
  <span className="season-card__aspect" style={aspectVariables(aspect) as CSSProperties}>
    <AspectMark aspect={aspect} size={120} decorative />
  </span>
);

export const SeasonWonBy = ({ aspect, name }: { aspect: AspectId; name: string }) => (
  <>
    <HudAspectName aspect={aspect}>{name}</HudAspectName> {words.recap.tookTheSeason}
  </>
);

const AspectPodium = ({
  game,
  own,
  alone = false,
}: {
  game: AspectSeasonGame;
  own: AspectId | null;
  alone?: boolean;
}) => {
  const { standings, winner } = aspectRaceStandings(game.aspect_race, game.aspect_members ?? null);
  return (
    <Card name="podium" alone={alone}>
      {winner && (
        <h2 className="season-card__title">
          <SeasonWonBy aspect={winner.id} name={winner.name} />
        </h2>
      )}
      <ol className="season-card__podium">
        {standings.map(({ id, name, rank, height }) => (
          <li key={id} data-own={id === own || undefined} data-race-aspect={id}>
            <b>{rank}</b>
            <span className="season-card__holder">
              <span className="items-center gap-2">
                <AspectMark aspect={id} size={28} decorative />
                <HudAspectName aspect={id}>{name}</HudAspectName>
              </span>
            </span>
            <span className="season-card__counts">
              <span className="season-card__count" data-race-figure="height">
                <Icon name="hyperstructure" size={18} />
                {formatExact(height)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
};

const DEED_TILES = 4;

const recapDeeds = (home: RaceHome): Deed[] =>
  [
    ...(home.glory > 0
      ? [{ icon: "victory" as const, value: formatAmount(home.glory), label: words.aspectPage.glory }]
      : []),
    ...deedsOf(home),
  ].slice(0, DEED_TILES);

const SeasonDeeds = ({ home }: { home: RaceHome }) => (
  <Card name="haul" title={words.recap.season}>
    <div className="season-card__tiles" data-race-deeds>
      {recapDeeds(home).map(({ icon, value, label }) => (
        <CardTile key={label} icon={icon} value={value} label={label} />
      ))}
    </div>
  </Card>
);

const SeasonOverview = ({ game }: { game: AspectSeasonGame }) => {
  const ref = gameRefOf(game);
  const own = seasonPlayerAspect(game);
  const totals = useSeasonTotals(ref);
  const champions = useRaceChampions(ref);
  const days = seasonDaysOf(game);
  const { standings, byAspect } = aspectRaceStandings(game.aspect_race, game.aspect_members ?? null);
  const inRaceOrder = (a: RaceChampion, b: RaceChampion) =>
    standings.indexOf(byAspect[a.aspect]) - standings.indexOf(byAspect[b.aspect]);
  return (
    <div className="season-chronicle" data-recap-overview>
      <AspectPodium game={game} own={own} alone />
      <article className="season-card" data-card="field">
        <span className="season-card__step">{words.recap.overviewCardNames.field}</span>
        <b className="season-card__big">{formatExact(game.player_count)}</b>
        <span className="season-card__title">{words.recap.realms(game.player_count)}</span>
        <ul className="season-chronicle__list">
          {standings.map(({ id, name, members }) => (
            <AspectRow key={id} aspect={id} own={id === own} value={members === null ? null : formatExact(members)}>
              {name}
            </AspectRow>
          ))}
        </ul>
      </article>
      {totals && (
        <article className="season-card" data-card="sites">
          <span className="season-card__step">{words.recap.theSeason}</span>
          <b className="season-card__big">{formatShort(totals.tiles_explored)}</b>
          <span className="season-card__title">{words.recap.tiles}</span>
          <div className="season-card__tiles">
            <CardTile icon="attack" value={formatShort(totals.battles)} label={words.recap.battles} />
            <CardTile icon="move" value={formatShort(totals.transactions.total)} label={words.recap.actions} />
            {days !== null && <CardTile icon="sun" value={formatExact(days)} label={words.recap.daysRun} />}
          </div>
        </article>
      )}
      {champions.length > 0 && (
        <article className="season-card" data-card="haul">
          <span className="season-card__step">{words.recap.champions}</span>
          <ul className="season-chronicle__list">
            {champions.toSorted(inRaceOrder).map(({ aspect, owner, glory }) => (
              <AspectRow key={aspect} aspect={aspect} value={formatAmount(glory)} icon="victory">
                <PlayerName account={owner} aspect={aspect} />
              </AspectRow>
            ))}
          </ul>
        </article>
      )}
    </div>
  );
};

const AspectRow = ({
  aspect,
  own = false,
  value,
  icon,
  children,
}: {
  aspect: AspectId;
  own?: boolean;
  value: string | null;
  icon?: IconMeaning;
  children: ReactNode;
}) => (
  <li
    data-own={own || undefined}
    data-field-aspect={aspect}
    style={aspectVariables(aspect) as CSSProperties}
    className="season-chronicle__row"
  >
    <span className="season-chronicle__lead">
      <AspectMark aspect={aspect} size={24} decorative />
      <span>{children}</span>
    </span>
    {value !== null && (
      <span className="season-chronicle__val">
        {icon && <Icon name={icon} size={18} />}
        {value}
      </span>
    )}
  </li>
);
