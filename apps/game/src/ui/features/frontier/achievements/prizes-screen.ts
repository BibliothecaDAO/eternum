import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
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
const HOARD = { phone: 72, desktop: 96 } as const;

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
  return kitOf(look).frame({
    title: words.prizes.title,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [
      column(
        [
          ...(pools
            ? [wholePrize(pools, look), column(pools.map((pool) => poolRow(pool, look)))]
            : [text(words.chat.loading, look.type.body, look.tone.muted)]),
        ],
        { gap: 12 },
      ),
    ],
  });
};

const wholePrize = (pools: readonly PrizePoolStanding[], look: HudLook): UiBox => {
  const { type, tone, phone } = look;
  return row(
    [
      kitOf(look).showcase({
        iconUrl: iconUrl(resourceMeaning(ResourcesIds.Lords), 128),
        size: HOARD[phone ? "phone" : "desktop"],
        tint: "surface",
      }),
      column(
        [
          text(inLords(pools.reduce((sum, { lords }) => sum + lords, 0n)), type.hero, tone.gold, { shrink: true }),
          text(words.prizes.paid, type.label, tone.muted, { shrink: true }),
        ],
        { grow: 1, gap: 4 },
      ),
    ],
    { key: "whole", gap: 16, align: "center", element: { tag: "div", attributes: { "data-prize-whole": "" } } },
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
