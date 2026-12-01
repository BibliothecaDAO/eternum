import "./referrals-page.css";

import type { InvitedFriends } from "@realms-world/identity";
import { aspectName } from "@bibliothecadao/types";
import { useState } from "react";

import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppNotice, AppPanel, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { INVITE_WORDS, REFERRALS_WORDS, TRY_AGAIN } from "@/ui/design-system/kit/words";
import { openXPost } from "@/utils/x-post";

import { PageFrame } from "../frame/page-frame";
import { SignedInOnly } from "../profile/profile-pages";
import { useInvitedFriends, useOwnInvite, useShareTally } from "../share/own-shares";

type Friend = InvitedFriends["friends"][number];

export const ReferralsPage = () => (
  <PageFrame title={REFERRALS_WORDS.title}>
    <SignedInOnly fallback={(card) => <div className="flex max-w-column flex-col gap-4">{card}</div>}>
      {() => <Referrals />}
    </SignedInOnly>
  </PageFrame>
);

const Referrals = () => {
  const read = useInvitedFriends();
  const tally = useShareTally();
  return (
    <div className="referrals-host">
      <div className="referrals" data-referrals>
        <InviteCard />
        <AppPanel
          title={REFERRALS_WORDS.friends}
          icon="person"
          cue={tally && tally.friendsPaid > 0 && REFERRALS_WORDS.earned(tally.fragmentsEarned, tally.friendsPaid)}
        >
          {read.isError ? (
            <ServiceFailure service="friends" error={read.error} retry={() => void read.refetch()} />
          ) : read.data ? (
            <FriendsList friends={read.data.friends} />
          ) : (
            <AppSkeleton />
          )}
        </AppPanel>
      </div>
    </div>
  );
};

const InviteCard = () => {
  const link = useOwnInvite();
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const aspect = link.aspect == null ? null : aspectName(link.aspect);
  const making = link.code === undefined && !link.failed ? INVITE_WORDS.making : undefined;
  const copy = () =>
    navigator.clipboard.writeText(link.url("system")).then(
      () => setCopied("copied"),
      () => setCopied("failed"),
    );
  const post = () => {
    openXPost(INVITE_WORDS.line(aspect), link.url("x"));
    link.posted();
  };
  return (
    <AppPanel title={REFERRALS_WORDS.invite} icon="people" painting="winter-fortress">
      <div className="flex flex-col gap-3" data-referrals-invite>
        <p className="text-app-strong text-app-gold">{REFERRALS_WORDS.reward}</p>
        {link.aspect !== undefined && (
          <p className="text-app-label text-app-muted">
            {aspect === null ? REFERRALS_WORDS.picksAspect : REFERRALS_WORDS.startsIn(aspect)}
          </p>
        )}
        <div className="referrals__actions">
          <AppButton
            kind="primary"
            size="lg"
            icon="copy"
            busy={making}
            disabled={link.code === undefined}
            onClick={() => void copy()}
          >
            {copied === "copied" ? INVITE_WORDS.copied : INVITE_WORDS.copy}
          </AppButton>
          <AppButton
            kind="secondary"
            size="lg"
            icon="share"
            busy={making}
            disabled={link.code === undefined}
            onClick={post}
          >
            {INVITE_WORDS.post}
          </AppButton>
        </div>
        {link.failed && (
          <AppNotice
            tone="bad"
            line={INVITE_WORDS.failed}
            actions={
              <AppButton kind="secondary" onClick={link.retry}>
                {TRY_AGAIN}
              </AppButton>
            }
          />
        )}
        {copied === "failed" && <AppNotice tone="bad" line={INVITE_WORDS.copyFailed} />}
      </div>
    </AppPanel>
  );
};

const FriendsList = ({ friends }: { friends: readonly Friend[] }) =>
  friends.length === 0 ? (
    <p className="referrals-friends__empty" data-invited-friends-empty>
      {REFERRALS_WORDS.noFriends}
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

const FriendRow = ({ friend }: { friend: Friend }) => {
  const name = friend.name ?? REFERRALS_WORDS.unnamed;
  return (
    <li className="referrals-friend" data-friend-state={friend.state}>
      <span className="referrals-friend__icon" aria-hidden="true">
        <Icon name={FRIEND_STATE_ICONS[friend.state]} size={20} />
      </span>
      <span className="referrals-friend__name">{name}</span>
      <span className="referrals-friend__pill">{REFERRALS_WORDS.states[friend.state]}</span>
      {friend.glory !== null && <span className="referrals-friend__glory">{REFERRALS_WORDS.glory(friend.glory)}</span>}
    </li>
  );
};
