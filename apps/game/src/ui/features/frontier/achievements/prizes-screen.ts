import { COINS_PICTURE } from "@/three/constants/kit-pictures";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import {
  formatExact,
  type PrizePoolName,
  type PrizePoolStanding,
  ResourcesIds,
  sharedWords,
} from "@bibliothecadao/types";

const LORDS = 10n ** 18n;
const SIGN = 48;
const HOARD = { stacked: 132, beside: 196 } as const;
const BESIDE_FROM = 600;
const EDGE = 32;
const HEAD = 72;

const SIGNS = {
  glory: "crown",
  progress: "hyperstructure",
  winnersBonus: "reward",
} as const satisfies Record<PrizePoolName, IconMeaning>;

const WAITS = {
  glory: "lock",
  progress: "lock",
  winnersBonus: "hourglass",
} as const satisfies Record<PrizePoolName, IconMeaning>;

const wholeLords = (amount: bigint): string => formatExact(amount / LORDS);
const inLords = (amount: bigint): string => `${wholeLords(amount)} ${sharedWords.lords}`;

export const prizesPage = (
  pools: readonly PrizePoolStanding[] | undefined,
  close: () => void,
  { look, width, height }: FrameSpace,
): UiBox => {
  const beside = width >= BESIDE_FROM;
  const whole = pools && wholePrize(pools, beside, look);
  const { width: wholeWidth, height: wholeHeight } = whole ? sizeWithin(whole, width) : { width, height };
  return kitOf(look).frame({
    title: words.prizes.title,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    mistUntil: beside ? { across: wholeWidth + EDGE } : { down: wholeHeight + HEAD },
    attributes: { "data-kit-sheet": "" },
    body: [
      pools && whole
        ? (beside ? row : column)(
            [
              whole,
              column(
                pools.map((pool) => poolRow(pool, look)),
                { grow: beside ? 1 : undefined, gap: 12 },
              ),
            ],
            { gap: beside ? 20 : 8, align: beside ? "center" : undefined },
          )
        : text(words.chat.loading, look.type.body, look.tone.muted),
    ],
  });
};

const wholePrize = (pools: readonly PrizePoolStanding[], beside: boolean, look: HudLook): UiBox => {
  const { type, tone } = look;
  return column(
    [
      kitOf(look).showcase({ iconUrl: COINS_PICTURE, size: HOARD[beside ? "beside" : "stacked"], tint: "surface" }),
      text(inLords(pools.reduce((sum, { lords }) => sum + lords, 0n)), type.hero, tone.gold),
      text(words.prizes.paid, type.label, tone.ink),
    ],
    { key: "whole", gap: 4, align: "center", element: { tag: "div", attributes: { "data-prize-whole": "" } } },
  );
};

const poolRow = ({ name, lords, share }: PrizePoolStanding, look: HudLook): UiBox => {
  const { type, tone } = look;
  return row(
    [
      image(iconUrl(SIGNS[name], 128), SIGN),
      column(
        [
          text(words.prizes.pools[name], type.strong, tone.ink),
          share === null ? wayIn(name, look) : ownShare(share, look),
        ],
        { gap: 4, grow: 1 },
      ),
      column([text(words.prizes.pool, type.label, tone.muted), text(wholeLords(lords), type.strong, tone.ink)], {
        align: "end",
      }),
    ],
    {
      key: name,
      gap: 12,
      align: "center",
      pad: [8, 4, 8, 4],
      element: {
        tag: "article",
        label: words.prizes.pools[name],
        attributes: { "data-prize-pool": name, "data-joined": String(share !== null) },
      },
    },
  );
};

const wayIn = (name: PrizePoolName, { type, tone }: HudLook): UiBox =>
  row([image(iconUrl(WAITS[name]), 16), text(words.prizes.joins[name], type.label, tone.ink, { shrink: true })], {
    gap: 6,
    align: "center",
  });

const ownShare = (share: bigint, { type, tone }: HudLook): UiBox =>
  row(
    [
      image(iconUrl(resourceMeaning(ResourcesIds.Lords)), 20),
      text(wholeLords(share), type.value, tone.gold, {
        element: { tag: "span", label: inLords(share), attributes: { role: "img" } },
      }),
      text(words.prizes.ifEndedNow, type.label, tone.muted, { shrink: true }),
    ],
    { gap: 6, align: "center", wrap: true },
  );
