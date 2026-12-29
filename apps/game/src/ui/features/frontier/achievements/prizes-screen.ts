import { COINS_PICTURE } from "@/three/constants/kit-pictures";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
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
const BESIDE_FROM = 600;

export const POOL_SIGNS = {
  glory: "crown",
  progress: "hyperstructure",
  winnersBonus: "reward",
} as const satisfies Record<PrizePoolName, IconMeaning>;

const WAITS = {
  glory: "lock",
  progress: "lock",
  winnersBonus: "hourglass",
} as const satisfies Record<PrizePoolName, IconMeaning>;

export const wholeLords = (amount: bigint): string => formatExact(amount / LORDS);
const inLords = (amount: bigint): string => `${wholeLords(amount)} ${sharedWords.lords}`;

export const prizesPage = (
  pools: readonly PrizePoolStanding[] | undefined,
  close: () => void,
  { look, width, height }: FrameSpace,
): UiBox => {
  return kitOf(look).frame({
    title: words.prizes.title,
    banner: { eyebrow: words.achievements.title, painting: "season-citadel", artUrl: iconUrl("reward-chest", 128) },
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [pools ? prizesInside(pools, look, width) : text(words.chat.loading, look.type.body, look.tone.muted)],
  });
};

const prizesInside = (pools: readonly PrizePoolStanding[], look: UiLook, width: number): UiBox => {
  const beside = width >= BESIDE_FROM;
  return (beside ? row : column)(
    [
      wholePrize(pools, look),
      column(
        pools.map((pool) => poolRow(pool, look)),
        { grow: beside ? 1 : undefined, gap: 12 },
      ),
    ],
    { gap: beside ? 20 : 8, align: beside ? "center" : undefined },
  );
};

export const wholePrizeOf = (pools: readonly PrizePoolStanding[]): string =>
  wholeLords(pools.reduce((sum, { lords }) => sum + lords, 0n));

const wholePrize = (pools: readonly PrizePoolStanding[], look: UiLook): UiBox =>
  kitOf(look).figure({
    key: "whole",
    size: "huge",
    burning: true,
    iconUrl: COINS_PICTURE,
    value: inLords(pools.reduce((sum, { lords }) => sum + lords, 0n)),
    tint: "gold",
    caption: words.prizes.paid,
    captionTint: "ink",
    attributes: { "data-prize-whole": "" },
  });

const poolRow = ({ name, lords, share }: PrizePoolStanding, look: UiLook): UiBox => {
  const { type, tone } = look;
  return row(
    [
      image(iconUrl(POOL_SIGNS[name], 128), SIGN),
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

const wayIn = (name: PrizePoolName, { type, tone }: UiLook): UiBox =>
  row([image(iconUrl(WAITS[name]), 16), text(words.prizes.joins[name], type.label, tone.ink, { shrink: true })], {
    gap: 6,
    align: "center",
  });

const ownShare = (share: bigint, { type, tone }: UiLook): UiBox =>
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
