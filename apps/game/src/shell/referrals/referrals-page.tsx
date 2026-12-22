import "./referrals-page.css";

import type { InvitedFriends } from "@realms-world/identity";
import { aspectName } from "@bibliothecadao/types";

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
import { useInvitedFriends, useOwnInvite, useShareTally } from "../share/own-shares";
import { ReferralCodes } from "./referral-codes";
import { APP_GIFT_SURFACE } from "../shop/app-gift-surface";
import { GiftedSealCodesList } from "../shop/gifted-seal-codes-list";

type Friend = InvitedFriends["friends"][number];
type Leader = NonNullable<InvitedFriends["leader"]>;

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
        {leader && <LeaderCard owner={owner} leader={leader} />}
        <AppPanel
          title={friends ? words.referrals.friendsCount(friends.length) : words.referrals.friends}
          icon="person"
          className="referrals__friends"
          cue={tally && tally.friendsPaid > 0 && words.referrals.earned(tally.fragmentsEarned, tally.friendsPaid)}
        >
          {read.isError ? (
            <ServiceFailure service="friends" error={read.error} retry={() => void read.refetch()} />
          ) : friends ? (
            <FriendsList friends={friends} />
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

const LeaderCard = ({ owner, leader }: { owner: string; leader: Leader }) => {
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const codes = gifts.filter(({ eventId }) => leader.codes.includes(eventId));
  return (
    <AppPanel title={words.referrals.leader} icon="crown">
      <div className="flex flex-col gap-4" data-referrals-leader>
        <p className="text-app-strong text-app-gold">{words.referrals.leaderReward}</p>
        {codes.length > 0 && (
          <section data-referrals-codes>
            <GiftedSealCodesList gifts={codes} surface={APP_GIFT_SURFACE} title={words.referrals.sealCodes} />
          </section>
        )}
      </div>
    </AppPanel>
  );
};

const FriendsList = ({ friends }: { friends: readonly Friend[] }) =>
  friends.length === 0 ? (
    <p className="referrals-friends__empty" data-invited-friends-empty>
      {words.referrals.noFriends}
    </p>
  ) : (
    <ul className="referrals-friends__list" data-invited-friends>
      {friends.map((friend) => (
        <FriendRow key={friend.id} friend={friend} />
      ))}
    </ul>
  );

const FRIEND_STATE_ICONS = { joined: "person", reached: "check", paid: "fragment" } as const satisfies Record<
  Friend["state"],
  "person" | "check" | "fragment"
>;

const FriendRow = ({ friend }: { friend: Friend }) => (
  <li className="referrals-friend" data-friend-state={friend.state}>
    <span className="referrals-friend__icon" aria-hidden="true">
      <Icon name={FRIEND_STATE_ICONS[friend.state]} size={20} />
    </span>
    <span className="referrals-friend__name">{friend.name ?? words.referrals.unnamed}</span>
    <span className="referrals-friend__pill">{words.referrals.states[friend.state]}</span>
    {friend.glory !== null && <span className="referrals-friend__glory">{words.referrals.glory(friend.glory)}</span>}
  </li>
);
