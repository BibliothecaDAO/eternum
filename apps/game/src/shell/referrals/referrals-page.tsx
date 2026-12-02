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
import {
  CLOSE,
  INVITE_WORDS,
  REFERRALS_WORDS,
  SEAL_CODE_WORDS,
  SHOP_WORDS,
  TRY_AGAIN,
} from "@/ui/design-system/kit/words";
import { openXPost } from "@/utils/x-post";

import { PageFrame } from "../frame/page-frame";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { SignedInOnly } from "../profile/profile-pages";
import { useGiveFragments, useInvitedFriends, useOwnInvite, useShareTally } from "../share/own-shares";
import { APP_GIFT_SURFACE } from "../shop/app-gift-surface";
import { GiftedSealCodesList } from "../shop/gifted-seal-codes-list";

type Friend = InvitedFriends["friends"][number];

const GIFT_BUNDLES = Object.values(STORE_PRODUCTS).map(({ fragments }) => fragments);

export const ReferralsPage = () => (
  <PageFrame title={REFERRALS_WORDS.title}>
    <SignedInOnly fallback={(card) => <div className="flex max-w-column flex-col gap-4">{card}</div>}>
      {(_account, owner) => <Referrals owner={owner} />}
    </SignedInOnly>
  </PageFrame>
);

const Referrals = ({ owner }: { owner: string }) => {
  const read = useInvitedFriends();
  const tally = useShareTally();
  const leader = read.data?.leader ?? null;
  return (
    <div className="referrals-host">
      <CardGrid as="div" className="referrals" data-referrals>
        <InviteCard />
        {leader && <LeaderCard owner={owner} bank={leader} />}
        <AppPanel
          title={REFERRALS_WORDS.friends}
          icon="person"
          className="referrals__friends"
          cue={tally && tally.friendsPaid > 0 && REFERRALS_WORDS.earned(tally.fragmentsEarned, tally.friendsPaid)}
        >
          {read.isError ? (
            <ServiceFailure service="friends" error={read.error} retry={() => void read.refetch()} />
          ) : read.data ? (
            <FriendsList friends={read.data.friends} bank={leader} />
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
  const { copy, copied, failed } = useCopy<"link" | "code">();
  const aspect = link.aspect == null ? null : aspectName(link.aspect);
  const code = link.code;
  const making = code === undefined && !link.failed ? INVITE_WORDS.making : undefined;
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
            onClick={() => copy("link", link.url("system"))}
          >
            {copied("link") ? INVITE_WORDS.copied : INVITE_WORDS.copy}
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
        {code !== undefined && (
          <div className="referrals__code" data-referrals-code={code}>
            <span className="text-app-label text-app-muted">{SEAL_CODE_WORDS.label}</span>
            <b className="text-app-strong text-app-ink">{code}</b>
            <AppButton kind="secondary" icon="copy" onClick={() => copy("code", code)}>
              {copied("code") ? SHOP_WORDS.copied : SHOP_WORDS.copyCode}
            </AppButton>
          </div>
        )}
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
        {failed && <AppNotice tone="bad" line={INVITE_WORDS.copyFailed} />}
      </div>
    </AppPanel>
  );
};

const LeaderCard = ({ owner, bank }: { owner: string; bank: LeaderBank }) => {
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const codes = gifts.filter(({ eventId }) => bank.codes.includes(eventId));
  return (
    <AppPanel title={REFERRALS_WORDS.leader} icon="crown">
      <div className="flex flex-col gap-4" data-referrals-leader>
        <BandBar bands={bank.bands} />
        <p className="text-app-strong text-app-ink" data-referrals-bank>
          {REFERRALS_WORDS.bank(bank.earnedCents, bank.leftCents)}
        </p>
        <p className="text-app-label text-app-muted">{REFERRALS_WORDS.cashout(LEADER_PAYOUT_CURRENCY)}</p>
        {codes.length > 0 && (
          <section data-referrals-codes>
            <GiftedSealCodesList gifts={codes} surface={APP_GIFT_SURFACE} title={REFERRALS_WORDS.sealCodes} />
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
              {REFERRALS_WORDS.band(band * LEADER_BAND_FRIENDS + 1, (band + 1) * LEADER_BAND_FRIENDS, cents)}
            </span>
          </li>
        );
      })}
    </ol>
    <span className="text-app-label text-app-muted">
      {REFERRALS_WORDS.counted(
        bands.reduce((sum, band) => sum + band, 0),
        LEADER_PLACES,
      )}
    </span>
  </div>
);

const FriendsList = ({ friends, bank }: { friends: readonly Friend[]; bank: LeaderBank | null }) =>
  friends.length === 0 ? (
    <p className="referrals-friends__empty" data-invited-friends-empty>
      {REFERRALS_WORDS.noFriends}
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
  const name = friend.name ?? REFERRALS_WORDS.unnamed;
  return (
    <li className="referrals-friend" data-friend-state={friend.state} data-giving={giving || undefined}>
      <span className="referrals-friend__icon" aria-hidden="true">
        <Icon name={FRIEND_STATE_ICONS[friend.state]} size={20} />
      </span>
      <span className="referrals-friend__name">{name}</span>
      <span className="referrals-friend__pill">{REFERRALS_WORDS.states[friend.state]}</span>
      {friend.glory !== null && <span className="referrals-friend__glory">{REFERRALS_WORDS.glory(friend.glory)}</span>}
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
              {REFERRALS_WORDS.give}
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
      <span className="text-app-strong text-app-ink">{REFERRALS_WORDS.giveTo(name)}</span>
      {sent === undefined ? (
        <div className="referrals-give__bundles">
          {GIFT_BUNDLES.map((fragments) => (
            <AppButton
              key={fragments}
              kind="secondary"
              icon="fragment"
              disabled={sending || !canGive(fragments)}
              busy={sending && toAnswer?.fragments === fragments ? REFERRALS_WORDS.give : undefined}
              onClick={() => give.mutate({ friend, fragments, after: bank.gifts })}
            >
              {REFERRALS_WORDS.bundle(fragments, leaderGiftCents(fragments))}
            </AppButton>
          ))}
        </div>
      ) : (
        <AppNotice tone="good" line={REFERRALS_WORDS.given(sent, name)} />
      )}
      {(give.isError || (toAnswer && !sending)) && <AppNotice tone="bad" line={REFERRALS_WORDS.giveFailed} />}
      <AppButton kind="quiet" onClick={onDone}>
        {CLOSE}
      </AppButton>
    </div>
  );
};
