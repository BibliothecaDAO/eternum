import { aspectName } from "@bibliothecadao/types";

import { button, notice, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { openXPost } from "@/utils/x-post";

import type { HallInvite } from "./use-hall-invite";

export const inviteLines = ({ link, copying, joined }: HallInvite): UiChildren => [
  ...(link.code === undefined
    ? [notice({ tint: "bad", line: words.invite.failed, action: button(words.tryAgain, link.retry), urgent: true })]
    : linkLines(link, link.code, copying)),
  joined && notice({ tint: "good", iconUrl: iconUrl("people"), line: words.sealCode.joinedInvite(joined.name) }),
];

const linkLines = (
  link: HallInvite["link"],
  code: string,
  { copy, copied, failed }: HallInvite["copying"],
): UiChildren => {
  const aspectWord = link.aspect == null ? null : aspectName(link.aspect);
  const post = () => {
    openXPost(words.invite.line(aspectWord), link.url("x"));
    link.posted();
  };
  return [
    text(
      aspectWord === null ? words.referrals.picksAspect : words.referrals.startsIn(aspectWord),
      TYPE.label,
      TONE.muted,
    ),
    row(
      [
        button(copied("link") ? words.invite.copied : words.invite.copy, () => copy("link", link.url("system")), {
          kind: "primary",
          iconUrl: iconUrl("copy"),
          grow: 1,
        }),
        button(words.invite.post, post, { iconUrl: iconUrl("share"), grow: 1 }),
      ],
      { gap: 8 },
    ),
    row(
      [
        column([text(words.referrals.yourCode, TYPE.label, TONE.muted), text(code, TYPE.strong, TONE.ink)], {
          grow: 1,
        }),
        button(copied("code") ? words.shop.copied : words.shop.copyCode, () => copy("code", code), { grow: 1 }),
      ],
      { gap: 8, align: "center", element: { tag: "div", attributes: { "data-invite-code": code } } },
    ),
    failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
  ];
};
