import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";

import { lordsTextOf } from "@/shell/value/ledger";
import { awaitsWallet } from "@/shell/value/season-reward";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import { COINS_PICTURE } from "@/three/constants/kit-pictures";
import { windowKit } from "@/three/game-ui/window-kit";
import { column, image, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { STARKNET_BUNKER_ICON } from "@/ui/design-system/domain-icon-meaning";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";

import type { InboxGifts, ReadGifts } from "./inbox-gifts";
import type { ReceivedPart, ReceivedRow } from "./received-rows";
import { serviceFailure } from "./service-failure";

const PICTURE = 44;
const RECEIVED_PICTURE = 36;
const PART_DATE = 78;
const EMPTY = { picture: 72, air: 24 } as const;
const PAID = "paid";

type Prize<Status extends SeasonRewardState["status"]> = Extract<SeasonRewardState, { status: Status }>;
type OwedPrize = Exclude<SeasonRewardState, Prize<"paid">>;

interface GiftView {
  read: ReadGifts | null;
  open: string | null;
  toggle: (key: string) => void;
  linkWallet: () => void;
}

export const giftLines = (gifts: InboxGifts, view: GiftView): UiChildren => {
  const { prize, received, unread } = gifts;
  const waits = toCollect(gifts, view.linkWallet);
  const lines = [
    prize && prize.status !== "paid" && !awaitsWallet(prize) && owedLine(prize, view.linkWallet),
    ...receivedLines(gifts, view),
    unread && serviceFailure("gifts", unread),
    !received && !unread && windowKit().loadingRows(words.inbox.received),
  ].filter((line): line is UiBox => Boolean(line));
  if (!waits && lines.length === 0) return [nothingReceived()];
  return [waits, ...lines.flatMap((line, index) => [(waits || index > 0) && windowKit().rule(), line])];
};

const receivedLines = ({ prize, received }: InboxGifts, view: GiftView): UiBox[] =>
  [
    ...(prize?.status === "paid" ? [{ at: prize.paidAt ?? Infinity, line: paidLine(prize, view) }] : []),
    ...(received ?? []).map((row) => ({ at: row.at, line: receivedLine(row, view) })),
  ]
    .toSorted((left, right) => right.at - left.at)
    .map(({ line }) => line);

const toCollect = ({ prize, isBunkerFree }: InboxGifts, linkWallet: () => void): UiBox | null =>
  windowKit().paneGroup(words.inbox.toCollect, [
    prize && prize.status !== "paid" && awaitsWallet(prize) && owedLine(prize, linkWallet),
    isBunkerFree && bunkerLine(linkWallet),
  ]);

const linkButton = (linkWallet: () => void): UiBox =>
  windowKit().button(words.linkWallet, linkWallet, { kind: "send", size: "small" });

const owedLine = (prize: OwedPrize, linkWallet: () => void): UiBox => {
  const awaits = awaitsWallet(prize);
  return windowKit().paneLine({
    key: "prize",
    lead: image(COINS_PICTURE, PICTURE),
    title: prize.status === "unposted" ? sharedWords.lords : `${lordsTextOf(prize.lords)} ${sharedWords.lords}`,
    detail: [
      words.inbox.prizeWhy(prize.seasonTitle),
      awaits ? words.inbox.prizeNeeds : words.inbox.prizeSends,
      ...(prize.status === "waiting" ? [words.inbox.left(formatDuration(prize.secondsLeft))] : []),
    ],
    mark: awaits
      ? undefined
      : text(words.inbox.onTheWay, windowKit().look.type.labelStrong, windowKit().look.tone.gold, { lines: 1 }),
    end: awaits ? [linkButton(linkWallet)] : [],
  });
};

const bunkerLine = (linkWallet: () => void): UiBox =>
  windowKit().paneLine({
    key: "bunker",
    lead: image(courtIcon(STARKNET_BUNKER_ICON, 128), PICTURE),
    title: words.cosmetics.starknetBunker,
    detail: [
      words.cosmetics.bunkerSkin.label,
      words.fragmentsPage.pack(nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS),
      words.inbox.bunkerWhy,
    ],
    end: [linkButton(linkWallet)],
  });

const markOf = (at: number, read: ReadGifts | null): UiBox =>
  column(
    [
      read !== null &&
        at > read.until &&
        text(words.inbox.isNew, windowKit().look.type.labelStrong, windowKit().look.tone.gold, { lines: 1 }),
      text(formatDate(at), windowKit().look.type.label, windowKit().look.tone.muted, { lines: 1 }),
    ],
    { align: "end" },
  );

const paidLine = (prize: Prize<"paid">, { read, open, toggle }: GiftView): UiBox =>
  windowKit().paneLine({
    key: PAID,
    lead: image(COINS_PICTURE, RECEIVED_PICTURE),
    title: `${lordsTextOf(prize.lords)} ${sharedWords.lords}`,
    detail: words.inbox.prizePaid(prize.seasonTitle),
    mark: prize.paidAt === null ? undefined : markOf(prize.paidAt, read),
    fold: { open: open === PAID, toggle: () => toggle(PAID), body: () => [whereItWent(prize)] },
  });

const whereItWent = ({ wallet, transactionUrl }: Prize<"paid">): UiBox =>
  row(
    [
      column(
        [
          text(words.inbox.sentToWallet, windowKit().look.type.label, windowKit().look.tone.muted),
          text(shortAddress(wallet), windowKit().look.type.labelStrong, windowKit().look.tone.ink),
        ],
        { grow: 1 },
      ),
      transactionUrl !== null &&
        windowKit().button(
          words.inbox.seeTransfer,
          () => void window.open(transactionUrl, "_blank", "noopener,noreferrer"),
          {
            size: "small",
            iconUrl: courtIcon("external-link"),
          },
        ),
    ],
    { gap: 10, align: "center", pad: [4, 6, 6, 6] },
  );

const receivedLine = (received: ReceivedRow, { read, open, toggle }: GiftView): UiBox => {
  const { key, icon: picture, title, why, at, parts } = received;
  return windowKit().paneLine({
    key,
    lead: image(courtIcon(picture, 128), RECEIVED_PICTURE),
    title,
    detail: why,
    mark: markOf(at, read),
    fold:
      parts.length === 0
        ? undefined
        : { open: open === key, toggle: () => toggle(key), body: () => parts.map(partLine) },
  });
};

const partLine = ({ key, title, detail, at }: ReceivedPart): UiBox =>
  row(
    [
      column(
        [
          text(title, windowKit().look.type.labelStrong, windowKit().look.tone.ink),
          detail !== undefined && text(detail, windowKit().look.type.label, windowKit().look.tone.muted),
        ],
        {
          grow: 1,
        },
      ),
      row([text(formatDate(at), windowKit().look.type.label, windowKit().look.tone.muted, { lines: 1 })], {
        width: PART_DATE,
        justify: "end",
      }),
    ],
    { key, gap: 10, align: "center", pad: [4, 6, 4, 6] },
  );

const nothingReceived = (): UiBox =>
  column(
    [
      image(COINS_PICTURE, EMPTY.picture),
      text(words.inbox.empty, windowKit().look.type.strong, windowKit().look.tone.ink, { align: "center" }),
      text(words.inbox.emptyLine, windowKit().look.type.label, windowKit().look.tone.muted, { align: "center" }),
    ],
    { key: "empty", gap: 4, align: "center", pad: [EMPTY.air, 0, EMPTY.air, 0] },
  );
