import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { formatDuration, sharedWords } from "@bibliothecadao/types";

import { lordsTextOf } from "@/shell/value/ledger";
import { awaitsWallet } from "@/shell/value/season-reward";
import { COINS_PICTURE } from "@/three/constants/kit-pictures";
import { button, paneLine, rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { STARKNET_BUNKER_ICON } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { InboxGifts } from "./inbox-gifts";

const PICTURE = 44;
const EMPTY = { picture: 72, faint: 0.45, air: 24 } as const;

export const giftLines = ({ prize, isBunkerFree }: InboxGifts, linkWallet: () => void): UiChildren => {
  const lines = [prize && prizeLine(prize, linkWallet), isBunkerFree && bunkerLine(linkWallet)].filter(
    (line): line is UiBox => Boolean(line),
  );
  return lines.length === 0
    ? [nothingWaits()]
    : lines.flatMap((line, index) => (index === 0 ? [line] : [rule(), line]));
};

const linkButton = (linkWallet: () => void): UiBox =>
  button(words.linkWallet, linkWallet, { kind: "send", size: "small" });

const prizeLine = (prize: NonNullable<InboxGifts["prize"]>, linkWallet: () => void): UiBox => {
  const awaits = awaitsWallet(prize);
  return paneLine({
    key: "prize",
    lead: image(COINS_PICTURE, PICTURE),
    title: prize.status === "unposted" ? sharedWords.lords : `${lordsTextOf(prize.lords)} ${sharedWords.lords}`,
    detail: [
      words.inbox.prizeWhy(prize.seasonTitle),
      awaits ? words.inbox.prizeGoes : words.inbox.prizeSends,
      ...(prize.status === "waiting" ? [words.inbox.left(formatDuration(prize.secondsLeft))] : []),
    ],
    mark: awaits ? undefined : text(words.inbox.onTheWay, TYPE.labelStrong, TONE.gold, { lines: 1 }),
    end: awaits ? [linkButton(linkWallet)] : [],
  });
};

const bunkerLine = (linkWallet: () => void): UiBox =>
  paneLine({
    key: "bunker",
    lead: image(iconUrl(STARKNET_BUNKER_ICON, 128), PICTURE),
    title: words.cosmetics.starknetBunker,
    detail: [
      words.inbox.bunkerWhat(nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS),
      words.inbox.bunkerWhy,
      words.inbox.bunkerGoes,
    ],
    end: [linkButton(linkWallet)],
  });

const nothingWaits = (): UiBox =>
  column(
    [
      image(COINS_PICTURE, EMPTY.picture, { opacity: EMPTY.faint, grey: true }),
      text(words.inbox.empty, TYPE.strong, TONE.ink, { align: "center" }),
      text(words.inbox.emptyLine, TYPE.label, TONE.muted, { align: "center" }),
    ],
    { key: "empty", gap: 4, align: "center", pad: [EMPTY.air, 0, EMPTY.air, 0] },
  );
