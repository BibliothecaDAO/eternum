import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import {
  type AchievementName,
  type AchievementStanding,
  type GloryStanding,
  nativeAchievementConstants as rules,
} from "@bibliothecadao/eternum/game-client";
import { formatShort, rankName, ResourcesIds } from "@bibliothecadao/types";

import { isNewStep, type SeenLines } from "./new-steps";

const SIGN = 32;
const NEW_OVER_SIGN = [-3, -16] as const;
const COLUMN_GAP = 16;
const LEAST_COLUMN = 300;
const COLUMN_FOOTS = [2, 5];

const SIGNS = {
  CROWN: "crown",
  BUILDER: "build",
  SCHOLAR: "research",
  GARDENER: "garden",
  FIGHTER: "attack",
  OATHKEEPER: "shrine",
  WELL_FINDER: "well",
  TACTICIAN: "target",
  EXPLORER: "explore",
  CHAMPION: "beast-tarrasque",
  SLAYER: "beast-hydra",
  CONQUEROR: "star",
  SEEKER: "search",
  RELIC_MASTER: "relics",
  BREAKER: "beast-wraith",
  ARCHIVIST: "hyperstructure",
  ALTAR_GUARD: "bane-altar-curse",
  MINER: "pickaxe",
  ALLY: "people",
  RAIDER: "raid",
  DUELIST: "military",
  WARLORD: "skull",
} as const satisfies Record<AchievementName, IconMeaning>;

type Group = GloryStanding["places"][number];

export const achievementsPage = (
  standing: GloryStanding,
  { close, openPrizes }: { close: () => void; openPrizes?: () => void },
  { look, width, height }: FrameSpace,
  seen: SeenLines = null,
): UiBox => {
  const wide = width >= (LEAST_COLUMN + COLUMN_GAP) * (COLUMN_FOOTS.length + 1);
  const columns = wide ? splitAt(standing.places, COLUMN_FOOTS) : [standing.places];
  return kitOf(look).frame({
    title: words.achievements.title,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    actions: openPrizes && [
      kitOf(look).button(words.prizes.title, openPrizes, { iconUrl: iconUrl(resourceMeaning(ResourcesIds.Lords)) }),
    ],
    body: [
      column(
        [
          gloryHead(standing, look),
          row(
            columns.map((groups) =>
              column(
                groups.map((group) => groupRows(group, look, seen)),
                { grow: 1, gap: 12 },
              ),
            ),
            { gap: COLUMN_GAP, align: "start" },
          ),
        ],
        { gap: 12 },
      ),
    ],
  });
};

const splitAt = (groups: readonly Group[], foots: readonly number[]): (readonly Group[])[] =>
  [0, ...foots].map((from, index) => groups.slice(from, foots[index]));

const gloryHead = ({ glory, renownPercent, renownLimitPercent }: GloryStanding, look: HudLook): UiBox => {
  const { type, tone } = look;
  return kitOf(look).panel({
    face: "well",
    gap: 4,
    pad: [10, 14, 10, 14],
    body: [
      row(
        [
          image(iconUrl("crown"), SIGN),
          text(words.deep.glory(Math.floor(glory)), type.heading, tone.gold, { grow: 1 }),
          text(words.achievements.renown(renownPercent), type.heading, tone.ink),
        ],
        { gap: 8, align: "center" },
      ),
      text(words.achievements.renownRule(rules.QUEST_RENOWN_PERCENT, renownLimitPercent), type.label, tone.muted, {
        align: "end",
      }),
    ],
  });
};

const groupRows = ({ place, achievements }: Group, look: HudLook, seen: SeenLines): UiBox => {
  const title = words.achievements.places[place];
  return column(
    [
      text(title, look.type.heading, look.tone.gold),
      ...achievements.map((each) => achievementRow(each, look, { isNew: isNewStep(each, seen) })),
    ],
    { key: place, gap: 4, element: { tag: "section", label: title } },
  );
};

interface AchievementMarks {
  bare?: boolean;
  isNew?: boolean;
  bestIn?: number | null;
}

const signOf = (name: AchievementName, isNew: boolean, look: UiLook): UiBox =>
  stack(
    [
      image(iconUrl(SIGNS[name]), SIGN),
      isNew && {
        ...kitOf(look).badge({ word: words.achievements.fresh, label: words.achievements.fresh }),
        offset: NEW_OVER_SIGN,
      },
    ],
    { width: SIGN, height: SIGN },
  );

export const achievementRow = (
  standing: AchievementStanding,
  look: UiLook,
  { bare = false, isNew = false, bestIn = null }: AchievementMarks = {},
): UiBox => {
  const { name, stepsDone, steps, next } = standing;
  const { type, tone } = look;
  return kitOf(look).listRow({
    key: name,
    lead: [signOf(name, isNew, look)],
    title: row(
      [
        text(words.achievements.names[name], type.strong, tone.ink, { lines: 1 }),
        bestIn !== null && text(words.seasonNamed(bestIn), type.label, tone.gold, { lines: 1 }),
      ],
      { gap: 6, align: "center" },
    ),
    bare,
    detail: words.achievements.lines[name],
    wraps: true,
    bar: {
      label: words.achievements.steps(stepsDone, steps.length),
      value: stepsDone + shareOfTheStep(standing),
      max: steps.length,
      segment: 1,
      tint: next ? "good" : "gold",
    },
    end: [
      next
        ? column(
            [
              row(
                [image(iconUrl("crown"), 16), text(formatShort(next.glory, { signed: true }), type.strong, tone.gold)],
                {
                  gap: 4,
                  align: "center",
                },
              ),
              text(progressOf(standing, next.target), type.label, tone.muted),
            ],
            { align: "end" },
          )
        : text(words.achievements.done, type.strong, tone.good),
    ],
    attributes: { "data-achievement": name },
  });
};

const shareOfTheStep = ({ count, stepsDone, steps, next }: AchievementStanding): number => {
  if (!next) return 0;
  const from = steps[stepsDone - 1] ?? 0;
  return Math.max(0, count - from) / (next.target - from);
};

const progressOf = ({ name, count }: AchievementStanding, target: number): string =>
  name === "CROWN" ? rankName(target) : words.achievements.progress(count, target);
