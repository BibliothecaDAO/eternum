import "./play-page.css";

import type { HeraldAspectRace } from "@bibliothecadao/eternum/game-sync";
import { questCatalog, questObjective, type AspectId, type QuestId } from "@bibliothecadao/types";
import type { ReactNode } from "react";

import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppGameCard, AppLink, AppPanel, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { words } from "@/ui/design-system/kit/words";
import { dayQuestFace } from "@/ui/features/frontier/day/day-quest-face";

import { BlitzPlay } from "../blitz-queue/blitz-play";
import { PageFrame } from "../frame/page-frame";
import { type DirectoryGame, gameRefOf } from "../herald";
import { Loading } from "../loading";
import { aspectRaceStandings, directoryDay, seasonEnded, seasonPlayerAspect, stageTriumphsOf } from "../season";
import { hasSeasonRealm } from "../season-pick";
import { resultsHref } from "../season-tab/results-link";
import { InviteFriendsButton } from "../referrals/invite-friends-button";
import { ReferralCodes } from "../referrals/referral-codes";
import { HyperstructureRaceStage } from "./hyperstructure-stage";
import type { PlayItem } from "./play-board";
import { type PlayFacts, type SourceGap, usePlayFacts } from "./play-facts";
import { LeadCard, RehearsalCard } from "./play-item";
import { SeasonCountdown } from "./season-countdown";

export const PlayPage = () => {
  const facts = usePlayFacts();
  if (isPreseason(facts)) {
    const results = [facts.board.lead, ...facts.board.results].filter((item) => item !== null);
    return (
      <SeasonCountdown
        opening={facts.opening}
        rehearsals={facts.board.rehearsals}
        signedIn={facts.signedIn}
        now={facts.now}
        results={results.length > 0 && <UnseenResultsPanel items={results} />}
      />
    );
  }
  const sessionLoading = facts.sessionStatus === "loading";
  const firstVisit = facts.sessionStatus === "anonymous" && facts.board?.lead?.verb === "play";
  const leadFrontier = facts.board?.lead?.game ?? null;
  const seasonRuns = leadFrontier !== null && facts.board?.lead?.verb !== "results";
  const leadRace = leadFrontier?.aspect_race ?? null;
  const hasActiveRealm = leadFrontier !== null && leadFrontier.status === "Live" && hasSeasonRealm(leadFrontier);
  const playerAspect = facts.signedIn ? seasonPlayerAspect(leadFrontier) : null;
  return (
    <PageFrame painting={firstVisit ? "dark-plains" : "brooding-plains"} stage={firstVisit}>
      <div data-play-page className="play-grid">
        <section className="flex min-w-0 flex-col gap-3">
          <LeadOrState facts={facts} />
          {facts.signedIn && <BlitzPlay />}
          {facts.identityFailure && (
            <ServiceFailure
              service="identity"
              error={facts.identityFailure.error}
              retry={facts.identityFailure.retry}
            />
          )}
          {facts.board && <SourceGaps gaps={facts.gaps} />}
        </section>
        {facts.board &&
          !sessionLoading &&
          (leadRace !== null ||
            hasActiveRealm ||
            playerAspect !== null ||
            (facts.sessionStatus === "anonymous" && leadFrontier !== null) ||
            facts.board.results.length > 0 ||
            facts.board.rehearsals.length > 0) && (
            <div className="play-side">
              {facts.board.results.length > 0 && <UnseenResultsPanel items={facts.board.results} />}
              {leadFrontier && leadRace !== null && (
                <AspectRacePreview
                  game={leadFrontier}
                  race={leadRace}
                  members={leadFrontier.aspect_members ?? null}
                  ownAspect={playerAspect}
                  now={facts.now}
                />
              )}
              {hasActiveRealm && leadFrontier && <TodayQuestPanel game={leadFrontier} now={facts.now} />}
              {seasonRuns && <PlayInviteStrip />}
              {facts.board.rehearsals.map((item) => (
                <RehearsalCard key={item.key} item={item} now={facts.now} signedIn={facts.signedIn} />
              ))}
            </div>
          )}
      </div>
    </PageFrame>
  );
};

const isPreseason = (
  facts: PlayFacts,
): facts is PlayFacts & {
  opening: NonNullable<PlayFacts["opening"]>;
  board: NonNullable<PlayFacts["board"]>;
} =>
  facts.sessionStatus !== "loading" &&
  facts.opening !== null &&
  facts.board !== undefined &&
  (facts.board.lead === null || facts.board.lead.verb === "results") &&
  facts.gaps.length === 0;

const LeadOrState = ({ facts }: { facts: PlayFacts }) => {
  if (facts.directory.isError)
    return (
      <QuietLead title={words.app.play}>
        <ServiceFailure
          service="directory"
          error={facts.directory.error}
          retry={() => void facts.directory.refetch()}
        />
      </QuietLead>
    );
  if (!facts.board || facts.sessionStatus === "loading")
    return (
      <QuietLead title={words.app.play}>
        <AppSkeleton rows={1} />
      </QuietLead>
    );
  if (!facts.board.lead) return null;
  return <LeadCard item={facts.board.lead} now={facts.now} signedIn={facts.signedIn} className="h-full" />;
};

const QuietLead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <AppGameCard age="frontier" painting="frontier-mist" size="lead" className="h-full" title={title} verb={children} />
);

const SourceGaps = ({ gaps }: { gaps: readonly SourceGap[] }) =>
  gaps.length === 0 ? null : (
    <div className="flex flex-col gap-2">
      {gaps.map((gap) =>
        gap.kind === "failed" ? (
          <ServiceFailure key={gap.service} service={gap.service} error={gap.error} retry={gap.retry} />
        ) : (
          <Loading key={gap.service} />
        ),
      )}
    </div>
  );

const AspectRacePreview = ({
  game,
  race,
  members,
  ownAspect,
  now,
}: {
  game: DirectoryGame;
  race: HeraldAspectRace;
  members: Readonly<Record<AspectId, number>> | null;
  ownAspect: AspectId | null;
  now: number;
}) => {
  const { finishHeight, byAspect } = aspectRaceStandings(race, members);
  const triumphs = stageTriumphsOf(race);
  const day = directoryDay(game, now);
  return (
    <AppPanel
      title={words.aspectPage.race}
      icon="crown"
      cue={
        <AppLink to="/season" className="text-app-label text-app-gold">
          {words.app.season}
        </AppLink>
      }
    >
      <HyperstructureRaceStage
        byAspect={byAspect}
        finishHeight={finishHeight}
        ownAspect={ownAspect}
        triumphs={triumphs}
        race={race}
        dayIndex={day.day !== undefined ? day.day - 1 : null}
        secondsLeft={day.secondsLeft}
      />
    </AppPanel>
  );
};

const questIdOf = (id: number): QuestId | null => questCatalog.find((quest) => quest.id === id)?.id ?? null;

const TodayQuestPanel = ({ game, now }: { game: DirectoryGame; now: number }) => {
  const day = directoryDay(game, now);
  const quest = game.player_state?.today_quest ?? null;
  const questId = quest !== null ? questIdOf(quest.quest_id) : null;
  if (day.day === undefined || quest === null || questId === null) return null;
  const face = dayQuestFace(questId);
  const share = quest.target > 0 ? Math.min(100, Math.round((quest.progress / quest.target) * 100)) : 0;
  return (
    <AppPanel title={words.dayBanner.today} icon="hourglass" className="play-today">
      <div className="play-today__quest" data-play-today>
        <span className="play-today__icon" aria-hidden="true">
          <Icon name={face.icon} size={34} />
        </span>
        <div className="play-today__body">
          <span className="play-today__name">{face.name}</span>
          <span className="play-today__summary">
            {words.dayBanner.summary(questObjective(face), quest.progress, quest.target, quest.labor)}
          </span>
          <div className="play-today__track" aria-hidden="true">
            <div className="play-today__fill" style={{ width: `${share}%` }} />
          </div>
        </div>
      </div>
    </AppPanel>
  );
};

const UnseenResultsPanel = ({ items }: { items: readonly PlayItem[] }) => (
  <AppPanel title={words.app.results} icon="victory">
    <div className="flex flex-col gap-2">
      {items.map((item) => (
        <div key={item.key} data-play-item={item.key} className="play-result-row">
          <span className="text-app-body text-app-ink">{seasonEnded(item.game)}</span>
          <AppButton
            kind="secondary"
            icon="leaderboard"
            to={resultsHref(gameRefOf(item.game))}
            data-play-verb="results"
          >
            {words.app.results}
          </AppButton>
        </div>
      ))}
    </div>
  </AppPanel>
);

const PlayInviteStrip = () => (
  <AppPanel title={words.referrals.invite} icon="people">
    <div className="play-invite" data-play-invite>
      <p className="play-invite__text text-app-label text-app-gold">{words.referrals.reward}</p>
      <ReferralCodes />
      <InviteFriendsButton />
    </div>
  </AppPanel>
);
