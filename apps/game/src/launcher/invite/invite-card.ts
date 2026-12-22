import { aspectName, ordersOfAspect } from "@bibliothecadao/types";

import { mark, notice, plate, rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { InviteFacts } from "./invite-facts";

const CREST = 62;
const ORDER = 22;
const FRAGMENTS = 30;

export const friendRewardPlate = (line: string, width?: number): UiBox =>
  plate(
    row([image(iconUrl("fragment"), FRAGMENTS), text(line, TYPE.label, TONE.ink, { shrink: true })], {
      width,
      gap: 10,
      pad: [8, 12, 8, 12],
      align: "center",
    }),
    { face: "well" },
  );

const teamOf = ({ aspect, members }: InviteFacts): UiBox | null =>
  aspect &&
  row(
    [
      ...ordersOfAspect(aspect).map(({ orderId }) => image(iconUrl(orderMeaning(orderId)), ORDER)),
      members !== null && text(words.aspectStep.members(members), TYPE.label, TONE.muted, { lines: 1 }),
    ],
    { gap: 8, align: "center" },
  );

export const unknownLinkNotice = (): UiBox =>
  notice({ tint: "warn", iconUrl: iconUrl("warning"), line: words.sharedLink.unknown });

export const inviteCard = (invite: InviteFacts, width: number): UiBox => {
  const { aspect, from, title, line, reward } = invite;
  const isTeam = aspect !== null;
  const align = isTeam ? "start" : "center";
  const names = column(
    [
      from !== null && text(from, TYPE.strong, TONE.ink, { writtenByPlayer: true, lines: 1, shrink: true }),
      text(title, TYPE.heading, TONE.gold, { align, shrink: true, element: { tag: "h1" } }),
      teamOf(invite),
    ],
    { gap: 4, grow: 1, shrink: true, align },
  );
  const crest = isTeam && mark({ size: CREST, iconUrl: iconUrl(aspectMeaning(aspect)), label: aspectName(aspect) });
  return plate(
    column(
      [
        row([crest, names], { gap: 12, align: "center" }),
        isTeam && rule(),
        text(line, TYPE.body, TONE.ink, { align: "center", element: { tag: "p" } }),
        reward !== null && friendRewardPlate(reward),
      ],
      { width, gap: 10, pad: [16, 16, 16, 16], element: { tag: "section", label: from ?? title } },
    ),
  );
};
