import { aspectName } from "@bibliothecadao/types";

import { useCopy } from "@/hooks/use-copy";
import { useInviteClaimOpen, useJoinedShare, useOwnInvite } from "@/shell/share/own-shares";
import { button, notice, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { openXPost } from "@/utils/x-post";

import { codeEntry } from "../codes/code-entry";
import { GrantedCard } from "../codes/granted-card";
import { type CodeReading, useCodeEntry } from "../codes/use-code-entry";
import { serviceFailure } from "../windows/service-failure";
import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

export const InviteWindow = ({ owner, onClose }: { owner: string; onClose: () => void }) => {
  const friendCode = useCodeEntry(owner);
  if (friendCode.granted) return <GrantedCard granted={friendCode.granted} onCollect={friendCode.collect} />;
  return <InviteForm friendCode={friendCode} onClose={onClose} />;
};

const InviteForm = ({ friendCode, onClose }: { friendCode: CodeReading; onClose: () => void }) => {
  const link = useOwnInvite();
  const copying = useCopy<"link" | "code">();
  const claimOpen = useInviteClaimOpen();
  const joined = useJoinedShare();
  const friend = claimOpen === false && joined.status === "ready" ? joined.joined : null;
  const canJoin = claimOpen !== false && claimOpen !== undefined;
  useSmallWindow(
    smallWindow({
      title: words.referrals.invite,
      close: onClose,
      body: () => [
        text(words.referrals.reward, TYPE.strong, TONE.gold),
        ...inviteLink(link, copying),
        friend && notice({ tint: "good", iconUrl: iconUrl("people"), line: words.sealCode.joinedInvite(friend.name) }),
        ...(canJoin && friendCode.entry ? codeEntry(words.referrals.friendCode, friendCode.entry) : []),
        canJoin && friendCode.unread && serviceFailure("season", friendCode.unread),
      ],
    }),
  );
  return null;
};

const inviteLink = (
  link: ReturnType<typeof useOwnInvite>,
  { copy, copied, failed }: ReturnType<typeof useCopy<"link" | "code">>,
): UiChildren => {
  const { code, aspect } = link;
  const aspectWord = aspect == null ? null : aspectName(aspect);
  const waits = {
    disabled: code === undefined,
    busy: code === undefined && !link.failed ? words.invite.making : undefined,
  };
  const post = () => {
    openXPost(words.invite.line(aspectWord), link.url("x"));
    link.posted();
  };
  return [
    aspect !== undefined &&
      text(
        aspectWord === null ? words.referrals.picksAspect : words.referrals.startsIn(aspectWord),
        TYPE.label,
        TONE.muted,
      ),
    button(copied("link") ? words.invite.copied : words.invite.copy, () => copy("link", link.url("system")), {
      kind: "primary",
      size: "large",
      iconUrl: iconUrl("copy"),
      ...waits,
    }),
    button(words.invite.post, post, { iconUrl: iconUrl("share"), ...waits }),
    code !== undefined &&
      row(
        [
          text(words.referrals.yourCode, TYPE.label, TONE.muted),
          text(code, TYPE.strong, TONE.ink, { grow: 1 }),
          button(copied("code") ? words.shop.copied : words.shop.copyCode, () => copy("code", code), { kind: "quiet" }),
        ],
        { gap: 12, align: "center", element: { tag: "div", attributes: { "data-invite-code": code } } },
      ),
    link.failed &&
      notice({ tint: "bad", line: words.invite.failed, action: button(words.tryAgain, link.retry), urgent: true }),
    failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
  ];
};
