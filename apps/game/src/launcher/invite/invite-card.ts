import { aspectName, ordersOfAspect } from "@bibliothecadao/types";

import { mark, name as nameMark, notice, panel, rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { aspectMeaning, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { InviteFacts } from "./invite-facts";

const CREST = 62;
const ORDER = 22;

const friendRewardNotice = (line: string): UiBox =>
  notice({ tint: "gold", dense: true, iconUrl: courtIcon("fragment"), line });

const teamOf = ({ aspect, members }: InviteFacts): UiBox | null =>
  aspect &&
  row(
    [
      ...ordersOfAspect(aspect).map(({ orderId }) => image(courtIcon(orderMeaning(orderId)), ORDER)),
      members !== null && text(words.aspectStep.members(members), TYPE.label, TONE.muted, { lines: 1 }),
    ],
    { gap: 8, align: "center" },
  );

export const unknownLinkNotice = (): UiBox =>
  notice({ face: "boxed", tint: "warn", iconUrl: courtIcon("warning"), line: words.sharedLink.unknown });

export const inviteCard = (invite: InviteFacts, width: number): UiBox => {
  const { aspect, from, title, line, reward } = invite;
  const isTeam = aspect !== null;
  const align = isTeam ? "start" : "center";
  const names = column(
    [
      from !== null && nameMark({ name: from, tint: "ink" }),
      text(title, TYPE.heading, TONE.gold, { align, shrink: true, element: { tag: "h1" } }),
      teamOf(invite),
    ],
    { gap: 4, grow: 1, shrink: true, align },
  );
  const crest = isTeam && mark({ size: CREST, iconUrl: courtIcon(aspectMeaning(aspect)), label: aspectName(aspect) });
  const card = panel({
    body: [
      column(
        [
          row([crest, names], { gap: 12, align: "center" }),
          isTeam && rule(),
          text(line, TYPE.body, TONE.ink, { align: "center", element: { tag: "p" } }),
          reward !== null && friendRewardNotice(reward),
        ],
        { gap: 10 },
      ),
    ],
    attributes: { "aria-label": from ?? title },
  });
  return { ...card, width };
};
