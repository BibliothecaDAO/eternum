import type { AspectId } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, stack, text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

interface SeasonEndingFacts {
  winner: AspectId;
  name: string;
  mistLifted: boolean;
  finish: () => void;
}

const MARK = { phone: 72, desktop: 96 };
const SHADE = 340;
const FROM_TOP = 0.12;

export const seasonEndingScreen = (
  { winner, name, mistLifted, finish }: SeasonEndingFacts,
  look: HudLook,
  { width, height }: { width: number; height: number },
): UiBox => {
  const { bigTitle, outlined, shade } = kitOf(look);
  const { phone, tone, type } = look;
  const line = column(
    [
      image(courtIcon(aspectMeaning(winner)), phone ? MARK.phone : MARK.desktop),
      bigTitle(name, { phone, tint: "gold" }),
      text(words.recap.tookTheSeason, outlined(type.title), tone.ink, { align: "center" }),
      mistLifted && text(words.seasonEndings.lifted, outlined(type.title), tone.ink, { align: "center" }),
    ],
    {
      gap: 8,
      align: "center",
      element: {
        tag: "div",
        attributes: { role: "status", "data-season-ending": "" },
        layer: { modal: false, close: finish, closesOutside: true },
      },
    },
  );
  return stack(
    [
      shade(width, SHADE, "top", 0.6),
      stack([line], { width, pad: [Math.round(height * FROM_TOP), 0, 0, 0], justify: "center" }),
    ],
    { width, height },
  );
};
