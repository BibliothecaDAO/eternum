import "./referrals-page.css";

import type { InvitedFriends, LeaderBank } from "@realms-world/identity";
import {
  aspectName,
  LEADER_BAND_CENTS,
  LEADER_BAND_FRIENDS,
  LEADER_PAYOUT_CURRENCY,
  LEADER_PLACES,
  leaderGiftCents,
  STORE_PRODUCTS,
} from "@bibliothecadao/types";
import { useState } from "react";

import { useCopy } from "@/hooks/use-copy";
import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppNotice, AppPanel, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { CardGrid } from "@/ui/design-system/kit/hud-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { words } from "@/ui/design-system/kit/words";
import { openXPost } from "@/utils/x-post";

import { PageFrame } from "../frame/page-frame";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { SignedInOnly } from "../profile/profile-pages";
import { useGiveFragments, useInvitedFriends, useOwnInvite, useShareTally } from "../share/own-shares";
import { ReferralCodes } from "./referral-codes";
import { APP_GIFT_SURFACE } from "../shop/app-gift-surface";
import { GiftedSealCodesList } from "../shop/gifted-seal-codes-list";

type Friend = InvitedFriends["friends"][number];

const GIFT_BUNDLES = Object.values(STORE_PRODUCTS).map(({ fragments }) => fragments);

export const ReferralsPage = () => (
  <PageFrame title={words.referrals.title}>
    <SignedInOnly fallback={(card) => <div className="flex max-w-column flex-col gap-4">{card}</div>}>
      {(_account, owner) => <Referrals owner={owner} />}
    </SignedInOnly>
  </PageFrame>
);

const Referrals = ({ owner }: { owner: string }) => {
  const read = useInvitedFriends();
  const tally = useShareTally();
  const leader = read.data?.leader ?? null;
  const friends = read.isError ? undefined : read.data?.friends;
  return (
    <div className="referrals-host">
      <CardGrid as="div" className="referrals" data-referrals>
        <InviteCard />
        {leader && <LeaderCard owner={owner} bank={leader} />}
        <AppPanel
          title={friends ? words.referrals.friendsCount(friends.length) : words.referrals.friends}
          icon="person"
          className="referrals__friends"
          cue={tally && tally.friendsPaid > 0 && words.referrals.earned(tally.fragmentsEarned, tally.friendsPaid)}
        >
          {read.isError ? (
            <ServiceFailure service="friends" error={read.error} retry={() => void read.refetch()} />
          ) : friends ? (
            <FriendsList friends={friends} bank={leader} />
          ) : (
            <AppSkeleton />
          )}
        </AppPanel>
      </CardGrid>
    </div>
  );
};

const InviteCard = () => {
  const link = useOwnInvite();
  const { copy, copied, failed } = useCopy<"link">();
  const aspect = link.aspect == null ? null : aspectName(link.aspect);
  const making = link.code === undefined && !link.failed ? words.invite.making : undefined;
  const post = () => {
    openXPost(words.invite.line(aspect), link.url("x"));
    link.posted();
  };
  return (
    <AppPanel title={words.referrals.invite} icon="people" painting="winter-fortress">
      <div className="flex flex-col gap-3" data-referrals-invite>
        <p className="text-app-strong text-app-gold">{words.referrals.reward}</p>
        {link.aspect !== undefined && (
          <p className="text-app-label text-app-muted">
            {aspect === null ? words.referrals.picksAspect : words.referrals.startsIn(aspect)}
          </p>
        )}
        <div className="referrals__actions">
          <AppButton
            kind="primary"
            size="lg"
            icon="copy"
            busy={making}
            disabled={link.code === undefined}
            onClick={() => copy("link", link.url("system"))}
          >
            {copied("link") ? words.invite.copied : words.invite.copy}
          </AppButton>
          <AppButton
            kind="secondary"
            size="lg"
            icon="share"
            busy={making}
            disabled={link.code === undefined}
            onClick={post}
          >
            {words.invite.post}
          </AppButton>
        </div>
        <ReferralCodes />
        {link.failed && (
          <AppNotice
            tone="bad"
            line={words.invite.failed}
            actions={
              <AppButton kind="secondary" onClick={link.retry}>
                {words.tryAgain}
              </AppButton>
            }
          />
        )}
        {failed && <AppNotice tone="bad" line={words.invite.copyFailed} />}
      </div>
    </AppPanel>
  );
};

const LeaderCard = ({ owner, bank }: { owner: string; bank: LeaderBank }) => {
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const codes = gifts.filter(({ eventId }) => bank.codes.includes(eventId));
  return (
    <AppPanel title={words.referrals.leader} icon="crown">
      <div className="flex flex-col gap-4" data-referrals-leader>
        <BandBar bands={bank.bands} />
        <p className="text-app-strong text-app-ink" data-referrals-bank>
          {words.referrals.bank(bank.earnedCents, bank.leftCents)}
        </p>
        <p className="text-app-label text-app-muted">{words.referrals.cashout(LEADER_PAYOUT_CURRENCY)}</p>
        {codes.length > 0 && (
          <section data-referrals-codes>
            <GiftedSealCodesList gifts={codes} surface={APP_GIFT_SURFACE} title={words.referrals.sealCodes} />
          </section>
        )}
      </div>
    </AppPanel>
  );
};

const BandBar = ({ bands }: { bands: LeaderBank["bands"] }) => (
  <div className="flex flex-col gap-2">
    <ol className="referrals-bands" data-referrals-bands>
      {LEADER_BAND_CENTS.map((cents, band) => {
        const filled = bands[band] ?? 0;
        return (
          <li key={cents} className="referrals-band" data-band-filled={filled}>
            <span className="referrals-band__track">
              <span className="referrals-band__fill" style={{ width: `${(filled / LEADER_BAND_FRIENDS) * 100}%` }} />
            </span>
            <span className="referrals-band__friends">
              {words.referrals.band(band * LEADER_BAND_FRIENDS + 1, (band + 1) * LEADER_BAND_FRIENDS, cents)}
            </span>
          </li>
        );
      })}
    </ol>
    <span className="text-app-label text-app-muted">
      {words.referrals.counted(
        bands.reduce((sum, band) => sum + band, 0),
        LEADER_PLACES,
      )}
    </span>
  </div>
);

const FriendsList = ({ friends, bank }: { friends: readonly Friend[]; bank: LeaderBank | null }) =>
  friends.length === 0 ? (
    <p className="referrals-friends__empty" data-invited-friends-empty>
      {words.referrals.noFriends}
    </p>
  ) : (
    <ul className="referrals-friends__list" data-invited-friends>
      {friends.map((friend) => (
        <FriendRow key={friend.id} friend={friend} bank={bank} />
      ))}
    </ul>
  );

const FRIEND_STATE_ICONS = { joined: "person", reached: "check", paid: "fragment" } as const satisfies Record<
  Friend["state"],
  "person" | "check" | "fragment"
>;

const FriendRow = ({ friend, bank }: { friend: Friend; bank: LeaderBank | null }) => {
  const [giving, setGiving] = useState(false);
  const { unanswered } = useGiveFragments();
  const name = friend.name ?? words.referrals.unnamed;
  return (
    <li className="referrals-friend" data-friend-state={friend.state} data-giving={giving || undefined}>
      <span className="referrals-friend__icon" aria-hidden="true">
        <Icon name={FRIEND_STATE_ICONS[friend.state]} size={20} />
      </span>
      <span className="referrals-friend__name">{name}</span>
      <span className="referrals-friend__pill">{words.referrals.states[friend.state]}</span>
      {friend.glory !== null && <span className="referrals-friend__glory">{words.referrals.glory(friend.glory)}</span>}
      {bank?.open && (
        <span className="referrals-friend__give">
          {giving ? (
            <GivePicker friend={friend.id} name={name} bank={bank} onDone={() => setGiving(false)} />
          ) : (
            <AppButton
              kind="secondary"
              icon="fragment"
              disabled={unanswered !== null && unanswered.friend !== friend.id}
              onClick={() => setGiving(true)}
            >
              {words.referrals.give}
            </AppButton>
          )}
        </span>
      )}
    </li>
  );
};

const GivePicker = ({
  friend,
  name,
  bank,
  onDone,
}: {
  friend: number;
  name: string;
  bank: LeaderBank;
  onDone: () => void;
}) => {
  const { give, unanswered, sending } = useGiveFragments();
  const sent = give.data?.fragments;
  const toAnswer = unanswered?.friend === friend ? unanswered : null;
  const canGive = (fragments: number) =>
    unanswered ? toAnswer?.fragments === fragments : leaderGiftCents(fragments) <= bank.leftCents;
  return (
    <div className="referrals-give" data-referrals-give>
      <span className="text-app-strong text-app-ink">{words.referrals.giveTo(name)}</span>
      {sent === undefined ? (
        <div className="referrals-give__bundles">
          {GIFT_BUNDLES.map((fragments) => (
            <AppButton
              key={fragments}
              kind="secondary"
              icon="fragment"
              disabled={sending || !canGive(fragments)}
              busy={sending && toAnswer?.fragments === fragments ? words.referrals.give : undefined}
              onClick={() => give.mutate({ friend, fragments, after: bank.gifts })}
            >
              {words.referrals.bundle(fragments, leaderGiftCents(fragments))}
            </AppButton>
          ))}
        </div>
      ) : (
        <AppNotice tone="good" line={words.referrals.given(sent, name)} />
      )}
      {(give.isError || (toAnswer && !sending)) && <AppNotice tone="bad" line={words.referrals.giveFailed} />}
      <AppButton kind="quiet" onClick={onDone}>
        {words.close}
      </AppButton>
    </div>
  );
};
