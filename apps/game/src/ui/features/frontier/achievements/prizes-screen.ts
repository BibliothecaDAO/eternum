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
const GAP = 10;
const LEAST_CARD = 300;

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

export const prizesPage = (
  pools: readonly PrizePoolStanding[] | undefined,
  close: () => void,
  { look, width, height }: FrameSpace,
): UiBox => {
  const [, right, , left] = look.window.bodyPad;
  const inner = width - left - right;
  const cards = (pools ?? []).map((pool) => poolCard(pool, look));
  return kitOf(look).frame({
    title: words.prizes.title,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [
      column(
        [
          pools
            ? kitOf(look).cardGrid(cards, {
                width: inner,
                across: inner >= (LEAST_CARD + GAP) * cards.length ? cards.length : 1,
                gap: GAP,
              })
            : text(words.chat.loading, look.type.body, look.tone.muted),
          text(words.prizes.paid, look.type.label, look.tone.muted, { align: "center" }),
        ],
        { gap: 12 },
      ),
    ],
  });
};

const poolCard = ({ name, lords, share }: PrizePoolStanding, look: HudLook): UiBox => {
  const { type, tone } = look;
  const joined = share !== null;
  return kitOf(look).card({
    key: name,
    title: words.prizes.pools[name],
    pictureUrl: iconUrl(SIGNS[name], 128),
    pictureAt: "side",
    tint: joined ? "good" : "muted",
    corner: kitOf(look).price({
      amounts: [
        {
          iconUrl: iconUrl(resourceMeaning(ResourcesIds.Lords)),
          value: wholeLords(lords),
          label: sharedWords.lords,
        },
      ],
    }),
    foot: column(
      [
        row(
          [
            image(iconUrl(joined ? "check" : WAITS[name]), 20),
            text(joined ? words.prizes.joined : words.prizes.joins[name], type.strong, joined ? tone.good : tone.ink, {
              shrink: true,
            }),
          ],
          { gap: 8, align: "center" },
        ),
        joined && text(words.prizes.estimate(wholeLords(share)), type.label, tone.ink),
      ],
      { gap: 4 },
    ),
    attributes: { "data-prize-pool": name, "data-joined": String(joined) },
  });
};
