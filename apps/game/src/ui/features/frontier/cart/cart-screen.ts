import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, text, type UiBox } from "@/three/ui/ui-node";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { RealmCart } from "@bibliothecadao/eternum/game-client";
import { formatAmount, RESOURCE_PRECISION, ResourcesIds, resourceName } from "@bibliothecadao/types";

const SIGN = 30;
const DONKEY = resourceMeaning(ResourcesIds.Donkey);

export const cartChip = (secondsLeft: number | undefined, open: boolean, press: () => void, look: HudLook): UiBox =>
  kitOf(look).chip(words.dayLeftCompact(secondsLeft), {
    start: image(courtIcon(DONKEY), look.chip.height - 2),
    tint: "bad",
    label: words.cart.title,
    press,
    expanded: open,
    attributes: { "data-cart": "" },
  });

export const cartSheet = (
  { waiting }: RealmCart,
  secondsLeft: number,
  close: () => void,
  { look, width, height }: FrameSpace,
): UiBox =>
  kitOf(look).frame({
    title: words.cart.title,

    closing: { label: words.close, close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [
      column(
        [
          ...waiting.map(({ resource, amount }) =>
            kitOf(look).listRow({
              key: String(resource),
              lead: [image(courtIcon(resourceMeaning(resource)), SIGN)],
              title: resourceName(resource, true),
              end: [text(formatAmount(Number(amount) / RESOURCE_PRECISION), look.type.strong, look.tone.ink)],
            }),
          ),
          text(words.cart.moves, look.type.body, look.tone.ink),
          kitOf(look).notice({
            face: "plain",
            tint: "bad",
            iconUrl: courtIcon("hourglass"),
            line: words.cart.lost(words.dayLeftCompact(secondsLeft)),
          }),
        ],
        { gap: 8 },
      ),
    ],
  });
