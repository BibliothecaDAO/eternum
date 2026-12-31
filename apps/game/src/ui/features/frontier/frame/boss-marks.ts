import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { beastMeaning } from "@/ui/design-system/domain-icon-meaning";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { type VeilBossStanding } from "@bibliothecadao/eternum/game-client";
import { VEIL_BOSSES, type VeilBossKind } from "@bibliothecadao/types";

import type { DayClock } from "../hud/day-clock";

export type StandingBoss = Pick<VeilBossStanding, "kind" | "now" | "tickSeconds">;

const bossFace = (kind: VeilBossKind): string => courtIcon(beastMeaning(VEIL_BOSSES[kind].model));

export const powerBadge = (
  { kind, now, tickSeconds }: StandingBoss,
  secondsLeft: DayClock["secondsLeft"],
  look: HudLook,
): UiBox => {
  const power = words.veilBoss.powerOf[kind](now.power);
  const left = words.dayLeftCompact(secondsLeft);
  return row(
    [
      kitOf(look).mark({
        size: 46,
        iconUrl: bossFace(kind),
        label: VEIL_BOSSES[kind].name,
        shape: "hexagon",
        tint: "gold",
      }),
      kitOf(look).notice({
        tint: "gold",
        line: row(
          [text(power, look.type.label, look.tone.gold), left !== "" && text(left, look.type.label, look.tone.ink)],
          { gap: 6 },
        ),
      }),
    ],
    {
      gap: 6,
      align: "center",
      element: {
        tag: "section",
        label: power,
        tip: [VEIL_BOSSES[kind].name, power, words.veilBoss.active(kind, now.power, tickSeconds), left]
          .filter(Boolean)
          .join(" · "),
        attributes: { "data-power-badge": "" },
      },
    },
  );
};
