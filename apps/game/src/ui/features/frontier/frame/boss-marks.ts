import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { beastMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nativeRingConstants as rules, type VeilBossStanding } from "@bibliothecadao/eternum/game-client";
import { formatCount, formatExact, sharedWords, VEIL_BOSSES, type VeilBossKind } from "@bibliothecadao/types";

import type { DayClock } from "../hud/day-clock";

const BAR_WIDTH = 420;
const BAR_HEIGHT = 56;
const LEAST = rules.VEIL_BOSS_POINTS_BASE;
const MOST = rules.VEIL_BOSS_POINTS_LIMIT;
const SEGMENTS = 4;

export type StandingBoss = Pick<VeilBossStanding, "kind" | "now">;

const bossFace = (kind: VeilBossKind): string => iconUrl(beastMeaning(VEIL_BOSSES[kind].model));

export const bossBar = ({ kind, now }: StandingBoss, look: HudLook, room: number): UiBox => {
  const { type, tone } = look;
  const { name } = VEIL_BOSSES[kind];
  const points = formatCount(now.points, sharedWords.points);
  return kitOf(look).panel({
    face: "panel",
    width: Math.min(room, BAR_WIDTH),
    height: BAR_HEIGHT,
    pad: [0, 16, 0, 8],
    justify: "center",
    label: name,
    attributes: { "data-boss-bar": "" },
    body: [
      row(
        [
          kitOf(look).mark({ size: 46, iconUrl: bossFace(kind), label: name, tint: "bad" }),
          column(
            [
              row([text(name, type.strong, tone.ink, { grow: 1 }), text(points, type.strong, tone.gold)], { gap: 8 }),
              row(
                [
                  text(formatExact(LEAST), type.label, tone.muted),
                  kitOf(look).bar({
                    label: points,
                    value: now.points - LEAST,
                    max: MOST - LEAST,
                    segment: (MOST - LEAST) / SEGMENTS,
                    height: 10,
                    grow: 1,
                  }),
                  text(formatExact(MOST), type.label, tone.muted),
                ],
                { gap: 8, align: "center" },
              ),
            ],
            { grow: 1, gap: 2 },
          ),
        ],
        { gap: 12, align: "center" },
      ),
    ],
  });
};

export const powerBadge = (
  { kind, now }: StandingBoss,
  { shareLeft, secondsLeft }: Pick<DayClock, "shareLeft" | "secondsLeft">,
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
        ring: { share: shareLeft ?? 0, tint: "gold" },
      }),
      kitOf(look).chip(power, {
        tint: "gold",
        end: left === "" ? undefined : text(left, look.type.label, look.tone.ink),
      }),
    ],
    { gap: 6, align: "center", element: { tag: "section", label: power, attributes: { "data-power-badge": "" } } },
  );
};
