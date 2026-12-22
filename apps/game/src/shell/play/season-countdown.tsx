import "./play-page.css";

import { aspectName, aspects, formatAmount, orders, ordersOfAspect, type AspectId } from "@bibliothecadao/types";
import { IdentityRequestError, type OrderIntent } from "@realms-world/identity";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { identityClient } from "@/hooks/context/identity-session";
import { useCopy } from "@/hooks/use-copy";
import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { fragmentsArt, SEAL_ART_URL, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { AGE_LOCKUP, orderMeaning } from "@/ui/design-system/icon-meaning";
import { AppButton, AppChip, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { AppClockChip, countdownLine } from "@/ui/design-system/kit/clock-chip";
import { OrderEmblem } from "@/ui/design-system/kit/order-emblem";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { words, countdownParts, type CountdownParts } from "@/ui/design-system/kit/words";
import { aspectOffer, invitedFirst, preselectedAspect, type AspectOffer } from "@/ui/features/game-entry/aspect-picker";

import { ShellWindow } from "../frame/shell-window";
import { StageFrame } from "../frame/stage-frame";
import { Loading } from "../loading";
import { seasonTitle, type SeasonOpening } from "../season";
import { InviteFriendsButton } from "../referrals/invite-friends-button";
import { useJoinedShare, useOwnInvite } from "../share/own-shares";
import { useRequestSignIn } from "../sign-in/connect";
import { ageOf } from "./ages";
import { orderIntentKey, useOrderIntent } from "./order-intent";
import type { PlayItem } from "./play-board";
import { ItemVerbButton, RehearsalCard } from "./play-item";
import { PREREGISTRATION_RULES_PATH } from "./preregistration-route";
import { PREREGISTRATION, prizeText, type PreregistrationPrize } from "./preregistration-prizes";
import { SealCodeCard } from "./seal-code-card";

type ChosenOrder = { orderId: number; orderName: string; fullOrderName: string; aspect: AspectId };

const COUNTDOWN_UNITS: readonly { key: keyof CountdownParts; label: string }[] = [
  { key: "days", label: words.countdown.units.days },
  { key: "hours", label: words.countdown.units.hours },
  { key: "minutes", label: words.countdown.units.minutes },
  { key: "seconds", label: words.countdown.units.seconds },
];

export const SeasonCountdown = ({
  opening,
  rehearsals,
  signedIn,
  now,
  results,
}: {
  opening: SeasonOpening;
  rehearsals: readonly PlayItem[];
  signedIn: boolean;
  now: number;
  results: ReactNode;
}) => {
  const requestSignIn = useRequestSignIn();
  const { owner, intent } = useOrderIntent();
  const joined = useJoinedShare();
  const [pickingAspect, setPickingAspect] = useState<AspectId | null>(null);

  const featuredRehearsal = rehearsals.find((item) => item.game.status === "Live") ?? rehearsals[0] ?? null;
  const otherRehearsals = featuredRehearsal ? rehearsals.filter((item) => item.key !== featuredRehearsal.key) : [];
  const members = intent.data?.members ?? null;
  const chosenOrder = signedIn && intent.data?.order != null ? aspectOrderOf(intent.data.order) : null;
  const offered = signedIn && joined.status === "ready" ? aspectOffer(joined.joined, null) : null;
  const retryInvite = signedIn && joined.status === "failed" ? joined.retry : null;

  const handlePickAspect = (aspect: AspectId) => {
    if (!signedIn) {
      requestSignIn();
      return;
    }
    if (members === null) return;
    setPickingAspect(aspect);
  };

  return (
    <StageFrame wide>
      <div data-season-countdown className="preseason-grid">
        <CountdownHero
          opening={opening}
          rehearsal={featuredRehearsal}
          signedIn={signedIn}
          now={now}
          registered={members && registeredPlayers(members)}
        />
        <div className="preseason-side">
          <AspectAndInviteCard
            season={opening.season}
            intentLoading={signedIn && !intent.data && !intent.isError}
            members={members}
            chosenOrder={chosenOrder}
            offered={offered}
            preselected={
              signedIn && joined.status === "loading"
                ? null
                : preselectedAspect(
                    chosenOrder?.aspect ?? null,
                    offered,
                    members && ((aspect) => aspectMembers(members, aspect)),
                  )
            }
            intentError={signedIn && intent.isError ? intent.error : null}
            retryIntent={() => void intent.refetch()}
            retryInvite={retryInvite}
            onPickAspect={handlePickAspect}
          />
          {opening.season === PREREGISTRATION.season && <PrizesCard />}
          {results}
          {signedIn && <SealCodeCard owner={owner} compact />}
          {otherRehearsals.map((item) => (
            <RehearsalCard key={item.key} item={item} now={now} signedIn={signedIn} />
          ))}
        </div>
      </div>
      {signedIn && pickingAspect !== null && members !== null && (
        <OrderPickWindow
          key={pickingAspect}
          owner={owner}
          aspect={pickingAspect}
          currentOrder={chosenOrder?.aspect === pickingAspect ? chosenOrder.orderId : null}
          members={members}
          onClose={() => setPickingAspect(null)}
        />
      )}
    </StageFrame>
  );
};

const CountdownHero = ({
  opening,
  rehearsal,
  signedIn,
  now,
  registered,
}: {
  opening: SeasonOpening;
  rehearsal: PlayItem | null;
  signedIn: boolean;
  now: number;
  registered: number | null;
}) => (
  <section className="preseason-hero">
    <div className="preseason-hero__brand">
      <img src={AGE_LOCKUP.frontier} alt={ageOf("frontier").name} className="preseason-hero__lockup" />
      <AppChip icon="calendar" tone="gold">
        {words.countdown.opens(words.formatUtcOpening(opening.startsAt, now))}
      </AppChip>
      <h1 className="preseason-hero__title">{words.seasonNamed(opening.season)}</h1>
    </div>
    <CountdownClock startsAt={opening.startsAt} now={now} />
    <p className="preseason-hero__line text-app-body text-app-muted">
      {words.countdown.line(aspects.length, opening.seasonDays)}
    </p>
    {registered !== null && (
      <p data-registered-players className="preseason-hero__line text-app-strong text-app-ink">
        {words.preseason.count(registered)}
      </p>
    )}
    {rehearsal !== null ? (
      <RehearsalCallout item={rehearsal} season={opening.season} signedIn={signedIn} now={now} />
    ) : (
      !signedIn && <CreateAccount word={words.preseason.register} />
    )}
  </section>
);

const CountdownClock = ({ startsAt, now }: { startsAt: number; now: number }) => {
  const parts = countdownParts(startsAt - now);
  return (
    <div className="countdown-clock" role="timer" aria-label={countdownLine("starts", startsAt, now)}>
      {COUNTDOWN_UNITS.map(({ key, label }, index) => (
        <Fragment key={key}>
          {index > 0 && (
            <span className="countdown-clock__sep" aria-hidden="true">
              :
            </span>
          )}
          <div className="countdown-clock__box" data-countdown-unit={key}>
            <span className="countdown-clock__value">{parts[key]}</span>
            <span className="countdown-clock__unit">{label}</span>
          </div>
        </Fragment>
      ))}
    </div>
  );
};

const RehearsalCallout = ({
  item,
  season,
  signedIn,
  now,
}: {
  item: PlayItem;
  season: number;
  signedIn: boolean;
  now: number;
}) => {
  const name = seasonTitle(item.game);
  const isLive = item.game.status === "Live";
  return (
    <div data-preseason-testnet data-play-item={item.key} className="preseason-testnet">
      <div className="preseason-testnet__head">
        {isLive ? (
          <AppChip tone="good" live>
            {words.countdown.rehearsalLive(name)}
          </AppChip>
        ) : (
          <AppClockChip prefix="starts" at={item.game.clock.start_main_at} now={now} />
        )}
        <p className="text-app-body text-app-ink">
          {isLive ? words.countdown.rehearsalLine(name, season) : words.countdown.rehearsalOpeningLine(name, season)}
        </p>
      </div>
      <div className="preseason-testnet__actions">
        <ItemVerbButton item={item} signedIn={signedIn} lead rehearsal />
        {!signedIn && !item.game.error && <span className="text-app-label text-app-muted">{words.countdown.free}</span>}
      </div>
    </div>
  );
};

const AspectAndInviteCard = ({
  season,
  intentLoading,
  members,
  chosenOrder,
  offered,
  preselected,
  intentError,
  retryIntent,
  retryInvite,
  onPickAspect,
}: {
  season: number;
  intentLoading: boolean;
  members: OrderIntent["members"] | null;
  chosenOrder: ChosenOrder | null;
  offered: AspectOffer | null;
  preselected: AspectId | null;
  intentError: unknown;
  retryIntent: () => void;
  retryInvite: (() => void) | null;
  onPickAspect: (aspect: AspectId) => void;
}) => (
  <AppPanel title={words.preseason.title(season)} icon="crown">
    <div className="preseason-card-body">
      <p className="text-app-label text-app-muted" data-registered={chosenOrder !== null || undefined}>
        {chosenOrder === null ? words.preseason.line : words.preseason.registeredLine}
      </p>
      {intentError !== null ? (
        <ServiceFailure service="season" error={intentError} retry={retryIntent} />
      ) : intentLoading ? (
        <Loading />
      ) : (
        <>
          {retryInvite !== null && (
            <AppNotice
              tone="warn"
              line={words.aspectStep.inviteUnread}
              actions={
                <AppButton kind="secondary" onClick={retryInvite}>
                  {words.tryAgain}
                </AppButton>
              }
            />
          )}
          <CardGrid className="preseason-aspects">
            {invitedFirst(offered).map(({ id, name }) => {
              const isJoined = chosenOrder?.aspect === id;
              return (
                <li key={id} style={aspectVariables(id) as CSSProperties}>
                  <button
                    type="button"
                    data-aspect={name}
                    data-aspect-id={id}
                    aria-pressed={preselected === id}
                    className="app-choice preseason-aspect-tile"
                    onClick={() => onPickAspect(id)}
                  >
                    <span className="preseason-aspect-tile__head">
                      <AspectMark aspect={id} size={32} decorative />
                      <span className="preseason-aspect-tile__name">{name}</span>
                      {isJoined && (
                        <span data-aspect-joined className="preseason-aspect-tile__joined">
                          {words.preseason.joined}
                        </span>
                      )}
                    </span>
                    {offered?.aspect === id && (
                      <span data-aspect-invited className="preseason-aspect-tile__invited">
                        {words.aspectStep.invitedBy(offered.sender)}
                      </span>
                    )}
                    <span className="preseason-aspect-tile__foot">
                      {isJoined ? (
                        <span data-chosen-order className="preseason-aspect-tile__order">
                          <OrderEmblem order={chosenOrder.orderId} size={18} />
                          <span>{chosenOrder.fullOrderName}</span>
                        </span>
                      ) : (
                        <span className="preseason-aspect-tile__orders">
                          {ordersOfAspect(id).map(({ orderId }) => (
                            <Icon key={orderId} name={orderMeaning(orderId)} size={18} />
                          ))}
                        </span>
                      )}
                      {members !== null && (
                        <span className="preseason-aspect-tile__members">
                          <Icon name="person" size={14} />
                          {formatAmount(aspectMembers(members, id))}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </CardGrid>
          <PreseasonInviteStrip season={season} />
        </>
      )}
    </div>
  </AppPanel>
);

const PreseasonInviteStrip = ({ season }: { season: number }) => (
  <div data-season-invite className="preseason-invite-strip">
    <div className="preseason-invite-strip__head">
      <span className="preseason-invite-strip__title">
        <Icon name="people" size={20} />
        <span className="text-app-strong text-app-ink">{words.referrals.invite}</span>
      </span>
      {season === PREREGISTRATION.season && (
        <span className="text-app-label text-app-gold">{words.preseason.friendTicket}</span>
      )}
    </div>
    <div className="preseason-invite-strip__row">
      <CopyInviteLink />
      <InviteFriendsButton />
    </div>
  </div>
);

const CopyInviteLink = () => {
  const { code, url } = useOwnInvite();
  const { copy, copied, failed } = useCopy<"link">();
  if (code === undefined) return null;
  return (
    <>
      <AppButton kind="secondary" icon="copy" onClick={() => copy("link", url("system"))}>
        {copied("link") ? words.invite.copied : words.invite.copy}
      </AppButton>
      {failed && <AppNotice tone="bad" line={words.invite.copyFailed} />}
    </>
  );
};

const PrizesCard = () => (
  <AppPanel title={words.preseason.prizes} icon="victory">
    <div className="preseason-card-body" data-preregistration-prizes>
      <p className="text-app-body text-app-ink">{words.preseason.ticket}</p>
      <dl className="preseason-prizes">
        {PREREGISTRATION.levels.map(({ players, prizes }) => (
          <div key={players} className="preseason-prizes__level" data-prize-level={players}>
            <dt>{words.preseason.level(players)}</dt>
            <dd>
              {prizes.map((prize) => (
                <span key={prize.kind} className="preseason-prizes__prize" data-prize={prize.kind}>
                  <PrizePicture prize={prize} />
                  <span>{prizeText(prize)}</span>
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-app-label text-app-muted">
        {words.preseason.levelsLine}{" "}
        <Link to={PREREGISTRATION_RULES_PATH} className="text-app-accent underline">
          {words.preseason.rules}
        </Link>
      </p>
    </div>
  </AppPanel>
);

const PrizePicture = ({ prize }: { prize: PreregistrationPrize }) =>
  prize.kind === "realms-nft" ? (
    <Icon name="realm" size={56} />
  ) : (
    <img src={prizeArt(prize)} alt="" width={56} height={56} decoding="async" />
  );

const prizeArt = (prize: Exclude<PreregistrationPrize, { kind: "realms-nft" }>) => {
  if (prize.kind === "fragments") return fragmentsArt(prize.amount);
  return prize.kind === "seal" ? SEAL_ART_URL : shopPackArt("Welcome");
};

const OrderPickWindow = ({
  owner,
  aspect,
  currentOrder,
  members,
  onClose,
}: {
  owner: string | null;
  aspect: AspectId;
  currentOrder: number | null;
  members: OrderIntent["members"];
  onClose: () => void;
}) => {
  const [selectedOrder, setSelectedOrder] = useState<number | null>(currentOrder);
  const client = useQueryClient();
  const choose = useMutation({
    mutationFn: (orderId: number) => identityClient.chooseOrder(orderId),
    onSuccess: (saved) => {
      client.setQueryData(orderIntentKey(owner), saved);
      onClose();
    },
    onError: (error) => {
      if (isAspectAlreadyChosen(error)) {
        void client.invalidateQueries({ queryKey: orderIntentKey(owner) });
        onClose();
      }
    },
  });
  const chosen = orders.find((each) => each.orderId === selectedOrder && each.aspect === aspect);

  return (
    <ShellWindow
      title={words.preseason.orderTitle}
      onClose={() => {
        choose.reset();
        onClose();
      }}
    >
      <div className="flex flex-col gap-4">
        <OrderRows aspect={aspect} chosen={selectedOrder} members={members} onPick={setSelectedOrder} />
        {choose.isError && chosen && (
          <ServiceFailure service="season" error={choose.error} retry={() => choose.mutate(chosen.orderId)} />
        )}
        <AppButton
          kind="primary"
          size="lg"
          className="w-full"
          disabled={chosen === undefined || choose.isPending}
          onClick={() => chosen && choose.mutate(chosen.orderId)}
        >
          {chosen ? words.preseason.playAs(chosen.orderName) : words.preseason.pick}
        </AppButton>
      </div>
    </ShellWindow>
  );
};

const OrderRows = ({
  aspect,
  chosen,
  members,
  onPick,
}: {
  aspect: AspectId;
  chosen: number | null;
  members: OrderIntent["members"];
  onPick: (order: number) => void;
}) => (
  <section className="preseason-orders" aria-label={words.preseason.orderTitle}>
    <p className="text-app-label text-app-muted">{words.preseason.orderLine(aspectName(aspect))}</p>
    <CardGrid className="grid-cols-2 gap-2.5">
      {ordersOfAspect(aspect).map(({ orderId, fullOrderName }) => (
        <li key={orderId}>
          <button
            type="button"
            data-order={fullOrderName}
            aria-pressed={chosen === orderId}
            onClick={() => onPick(orderId)}
            className="app-choice w-full"
          >
            <span className="flex w-full flex-col items-center gap-2 text-center">
              <OrderEmblem order={orderId} size={48} />
              <span className="flex flex-col">
                <span className="text-app-heading text-app-ink">{fullOrderName}</span>
                <span className="text-app-label text-app-muted">{words.aspectStep.members(members[orderId] ?? 0)}</span>
              </span>
            </span>
          </button>
        </li>
      ))}
    </CardGrid>
  </section>
);

export const CreateAccount = ({ word = words.countdown.create }: { word?: string }) => {
  const requestSignIn = useRequestSignIn();
  return (
    <div className="flex flex-col items-center gap-2">
      <AppButton kind="primary" size="lg" icon="play" step onClick={() => requestSignIn()}>
        {word}
      </AppButton>
      <span className="text-app-label text-app-muted">{words.countdown.free}</span>
    </div>
  );
};

const isAspectAlreadyChosen = (error: unknown) =>
  error instanceof IdentityRequestError && error.status === 409 && error.code === "aspect_chosen";

const registeredPlayers = (members: OrderIntent["members"]) =>
  Object.values(members).reduce((sum, count) => sum + count, 0);

const aspectMembers = (members: OrderIntent["members"], aspect: AspectId) =>
  ordersOfAspect(aspect).reduce((sum, { orderId }) => sum + (members[orderId] ?? 0), 0);

const aspectOrderOf = (orderId: number): ChosenOrder | null => {
  const found = orders.find((each) => each.orderId === orderId);
  if (!found?.aspect) return null;
  return {
    orderId: found.orderId,
    orderName: found.orderName,
    fullOrderName: found.fullOrderName,
    aspect: found.aspect,
  };
};
