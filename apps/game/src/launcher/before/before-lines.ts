import { type AspectId, aspectName, FRIEND_FRAGMENTS } from "@bibliothecadao/types";

import { PREREGISTRATION, prizeArt, prizeText } from "@/shell/play/preregistration-prizes";
import { PREREGISTRATION_RULES_PATH } from "@/shell/play/preregistration-route";
import { bigButton, button, notice, paneLine, rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiColor, type UiImage } from "@/three/ui/ui-node";
import { fragmentsArt } from "@/ui/design-system/domain-icon-meaning";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { placeBanner } from "../place-frame";
import { unknownLinkNotice } from "../invite/invite-card";
import type { GateInvite } from "../invite/invite-facts";
import { failurePlate } from "../place-failure";
import type { BeforeDoors, BeforeFacts } from "./before-screen";

export interface LinesRoom {
  width: number;
  phone: boolean;
  isShort: boolean;
}

const CREST = 44;
const PRIZE = 36;
const NFT = 34;
const GIFT = 44;
const BESIDE = 6;
const RULES_SHARE = 0.4;

const read = (line: string, tone: UiColor = TONE.muted): UiBox =>
  column([text(line, TYPE.label, tone, { element: { tag: "p" } })], {
    pad: [0, BESIDE, 0, BESIDE],
  });

const levelLines = (friendTicket: string | null): UiChildren => [
  read(words.preseason.ticket, TONE.ink),
  friendTicket !== null && read(friendTicket, TONE.ink),
  ...PREREGISTRATION.levels.toReversed().map(({ players, prizes }) =>
    paneLine({
      key: `level-${players}`,
      lead: image(prizeArt(prizes[0]!), PRIZE),
      title: prizes.map(prizeText).join(" + "),
      detail: words.preseason.opensAt(players),
    }),
  ),
  read(words.preseason.levelsLine),
];

const prizesLine = (facts: BeforeFacts, { togglePrizes }: BeforeDoors, { isShort }: LinesRoom): UiBox =>
  paneLine({
    key: "prizes",
    lead: image(prizeArt({ kind: "realms-nft", count: 1 }), NFT),
    title: words.preseason.prizes,
    detail: words.preseason.winRealmsNft,
    fold: {
      open: facts.arePrizesOpen,
      toggle: togglePrizes,
      body: () => levelLines(isShort ? facts.friendTicket : null),
    },
  });

const rulesLine = ({ follow }: BeforeDoors): UiBox =>
  paneLine({
    key: "rules",
    lead: iconUrl("book"),
    title: words.preseason.rules,
    href: PREREGISTRATION_RULES_PATH,
    press: () => follow(PREREGISTRATION_RULES_PATH),
  });

const codeLine = ({ askCode }: BeforeDoors): UiBox =>
  paneLine({ key: "code", lead: iconUrl("final-seal"), title: words.sealCode.haveCode, press: askCode });

const crestOf = (aspect: AspectId): UiImage => image(iconUrl(aspectMeaning(aspect), 128), CREST);

const refusalPlate = (line: string): UiBox =>
  notice({ face: "boxed", tint: "warn", iconUrl: iconUrl("warning"), line, urgent: true });

const keptLines = (own: AspectId, { chosen, friendTicket, refusal }: BeforeFacts, isShort: boolean): UiChildren => [
  paneLine({ key: "kept", lead: crestOf(own), title: words.preseason.registered, detail: aspectName(own) }),
  ...(refusal === null ? changeLines(chosen === own, friendTicket, isShort) : [refusalPlate(refusal)]),
];

const changeLines = (isOwnPressed: boolean, friendTicket: string | null, isShort: boolean): UiChildren => [
  !isShort && read(words.preseason.changeTower, TONE.ink),
  isShort && isOwnPressed && read(words.preseason.changeShort, TONE.ink),
  friendTicket !== null && !isShort && read(friendTicket),
];

const giftTo = (receiver: string): UiBox =>
  column(
    [
      text(receiver, TYPE.label, TONE.muted, { lines: 1, align: "center" }),
      image(fragmentsArt(FRIEND_FRAGMENTS), GIFT),
      text(words.sharedLink.gift, TYPE.strong, TONE.gold, { lines: 1, align: "center" }),
    ],
    { align: "center", gap: 2, grow: 1 },
  );

const giftsRow = (sender: string | null): UiBox =>
  row([giftTo(words.sharedLink.friend(sender)), giftTo(words.app.you)], { align: "center" });

const inviteLines = ({ line, reward, sender }: GateInvite, lead: UiImage | string, isShort: boolean): UiChildren => {
  const told = (detail: string | undefined) => paneLine({ key: "invite", lead, title: line, detail });
  if (reward === null) return [told(undefined)];
  return isShort ? [told(reward)] : [told(words.sharedLink.rewardWhen), giftsRow(sender)];
};

const pickedLine = (aspect: AspectId, isShort: boolean): UiBox =>
  paneLine({
    key: "picked",
    lead: crestOf(aspect),
    title: words.aspectStep.join(aspectName(aspect)),
    detail: isShort ? undefined : words.sharedLink.allies,
  });

const choiceLines = (facts: BeforeFacts, isShort: boolean): UiChildren => {
  const { own, chosen, invite, isLinkUnknown } = facts;
  const notice = isLinkUnknown && unknownLinkNotice();
  if (own !== null) return [notice, ...keptLines(own, facts, isShort)];
  if (invite && chosen !== null && invite.aspect === chosen) return inviteLines(invite, crestOf(chosen), isShort);
  return [
    notice,
    ...(invite ? inviteLines(invite, iconUrl("people"), isShort) : []),
    chosen === null
      ? read(isShort ? words.preseason.pickShort : words.preseason.line, TONE.ink)
      : pickedLine(chosen, isShort),
  ];
};

const rehearsalButtons = ({ rehearsals }: BeforeFacts): UiBox | null =>
  rehearsals.length === 0
    ? null
    : row(
        rehearsals.map(({ key, word, press }) => ({
          ...button(word, press, { iconUrl: iconUrl("play"), disabled: press === null }),
          key,
        })),
        { gap: 8, wrap: true, justify: "center" },
      );

const leadButton = ({ lead }: BeforeFacts, room: LinesRoom): UiBox =>
  row([bigButton({ ...lead, width: room.width - 2 * BESIDE }, room)], { justify: "center" });

const otherLines = (facts: BeforeFacts, doors: BeforeDoors, room: LinesRoom): UiBox => {
  const { width, phone } = room;
  const rules = facts.hasPrizes && rulesLine(doors);
  const code = codeLine(doors);
  const sideBySide = phone && rules;
  const foot = sideBySide
    ? [
        row([
          { ...rules, width: Math.floor(width * RULES_SHARE) },
          { ...code, width: Math.floor(width * (1 - RULES_SHARE)) },
        ]),
      ]
    : [rules, rules && rule(), code];
  const isPrizesAbove = phone && facts.arePrizesOpen;
  const prizes = facts.hasPrizes && !isPrizesAbove && [prizesLine(facts, doors, room), rule()];
  return column([...(prizes || []), ...foot]);
};

const waysInRows = (facts: BeforeFacts, doors: BeforeDoors, { width }: LinesRoom): UiBox => {
  const { hasPrizes, arePrizesOpen, rehearsals } = facts;
  const way = (word: string, press: (() => void) | null) =>
    button(word, press, { kind: "bare", size: "small", disabled: press === null });
  return column([
    rehearsals.length > 0 &&
      row(
        rehearsals.map(({ key, word, press }) => ({ ...way(word, press), key })),
        { width, wrap: true, justify: "center" },
      ),
    row(
      [
        hasPrizes && !arePrizesOpen && way(words.preseason.prizes, doors.togglePrizes),
        hasPrizes && way(words.preseason.rules, () => doors.follow(PREREGISTRATION_RULES_PATH)),
        way(words.sealCode.haveCode, doors.askCode),
      ],
      { width, justify: "between", align: "center", pad: [0, BESIDE, 0, BESIDE] },
    ),
  ]);
};

interface BeforeLines {
  told: UiBox;
  pinned: UiBox | null;
}

export const beforeLines = (facts: BeforeFacts, doors: BeforeDoors, room: LinesRoom): BeforeLines => {
  const gap = room.phone ? 8 : 10;
  const choice = facts.chosen ?? facts.own;
  const head = placeBanner(
    room.phone && facts.arePrizesOpen ? words.preseason.prizes : words.aspectStep.title,
    "season-citadel",
    choice ? aspectMeaning(choice) : "flag",
    room.width,
    room.phone,
    facts.title,
  );
  const ways = room.isShort ? waysInRows : otherLines;
  const others = facts.hasCodes && ways(facts, doors, room);
  const foot = [
    facts.failure && failurePlate(facts.failure),
    leadButton(facts, room),
    !room.isShort && rehearsalButtons(facts),
    others,
  ];
  if (room.phone && facts.arePrizesOpen)
    return {
      told: column([head, prizesLine(facts, doors, room)], { gap }),
      pinned: column(foot, { gap, pad: [gap, 0, 0, 0] }),
    };
  return { told: column([head, ...choiceLines(facts, room.isShort), ...foot], { gap }), pinned: null };
};
