import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiLook } from "@/three/ui/ui-look";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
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
const COLUMN_GAP = 16;
const LEAST_COLUMN = 300;
const COLUMN_FOOTS = [2, 5];

const SIGNS = {
  CROWN: "crown",
  BUILDER: "build",
  SCHOLAR: "research",
  GARDENER: "garden",
  KEEPER: "keeper",
  SHEPHERD: "shepherd",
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
  { close, openPrizes, tabs }: { close: () => void; openPrizes?: () => void; tabs?: UiBox },
  { look, width, height }: FrameSpace,
  seen: SeenLines = null,
): UiBox => {
  const wide = width >= (LEAST_COLUMN + COLUMN_GAP) * (COLUMN_FOOTS.length + 1);
  const columns = wide ? splitAt(standing.places, COLUMN_FOOTS) : [standing.places];
  return kitOf(look).frame({
    title: words.seasonBoard.phoneTitle,
    heading: words.seasonWord,
    iconUrl: iconUrl("crown"),
    fullHeight: true,
    closing: { label: words.close, close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-season-achievements": "" },
    actions: openPrizes && [
      kitOf(look).button(words.prizes.title, openPrizes, { iconUrl: iconUrl(ResourcesIds.Lords) }),
    ],
    body: [
      tabs,
      column(
        [
          gloryHead(standing, look, Boolean(openPrizes)),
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

const gloryHead = (
  { places, glory, renownPercent, renownLimitPercent }: GloryStanding,
  look: HudLook,
  hasPrizes: boolean,
): UiBox => {
  const { type, tone, phone } = look;
  const crown = image(iconUrl("crown"), SIGN);
  const won = text(words.deep.glory(Math.floor(glory)), type.heading, tone.gold, { grow: phone ? 0 : 1, lines: 1 });
  const needsBoss =
    hasPrizes &&
    places.some(({ achievements }) => achievements.some(({ name, count }) => name === "SLAYER" && count === 0));
  const qualification =
    needsBoss && text([words.prizes.pools.glory, words.prizes.joins.glory].join(" · "), type.label, tone.warn);
  const renown = text(words.achievements.renown(renownPercent), type.heading, tone.ink, { lines: 1 });
  const rule = text(
    words.achievements.renownRule(rules.QUEST_RENOWN_PERCENT, renownLimitPercent),
    type.label,
    tone.muted,
    { align: phone ? "start" : "end" },
  );
  return kitOf(look).panel({
    face: "well",
    gap: 4,
    pad: [10, 14, 10, 14],
    body: phone
      ? [row([crown, column([won, qualification, renown, rule], { gap: 4, grow: 1 })], { gap: 12, align: "center" })]
      : [
          row([crown, won, renown], { gap: 8, align: "center" }),
          row([qualification, rule], { gap: 8, justify: qualification ? "between" : "end" }),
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
  seasonUnder?: boolean;
}

export const achievementRow = (
  standing: AchievementStanding,
  look: UiLook,
  { bare = false, isNew = false, bestIn = null, seasonUnder = false }: AchievementMarks = {},
): UiBox => {
  const { name, stepsDone, steps, next } = standing;
  const { type, tone } = look;
  const season = bestIn !== null && text(words.seasonNamed(bestIn), type.label, tone.gold, { lines: 1 });
  const nameLine = row(
    [
      text(words.achievements.names[name], type.strong, tone.ink, { lines: 1 }),
      isNew && kitOf(look).badge({ word: words.achievements.fresh, label: words.achievements.fresh }),
      !seasonUnder && season,
    ],
    { gap: 6, align: "center" },
  );
  return kitOf(look).listRow({
    key: name,
    lead: [image(iconUrl(SIGNS[name]), SIGN)],
    title: seasonUnder ? column([nameLine, season]) : nameLine,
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
