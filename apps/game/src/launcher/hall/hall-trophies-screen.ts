import { formatExact, formatOrdinal } from "@bibliothecadao/types";

import type { GreatHall } from "@/three/launcher/hall";
import type { HallThing } from "@/three/launcher/hall-stands";
import type { TrophyMetal } from "@/three/launcher/hall-trophies";
import type { PlaceScreen } from "@/three/launcher/place";
import { appLook, badge, listRow, outlined, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox, type UiChildren, type UiColor } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { achievementRow } from "@/ui/features/frontier/achievements/achievements-screen";

import type { PlaceRoom } from "../place-frame";
import type { HallAchievement, HallSeasons, HallTrophy } from "./hall-standings";

const SIGN = { phone: { title: 14, count: 12 }, desktop: { title: 18, count: 14 } } as const;
const EDGE = 6;
const BESIDE_BAR = 52;

const METAL_INK: Record<TrophyMetal, UiColor> = {
  stone: [0.93, 0.92, 0.9, 1],
  bronze: [1, 0.92, 0.83, 1],
  silver: [0.9, 0.94, 1, 1],
  gold: [1, 0.92, 0.6, 1],
};

const countOf = ({ done, all }: HallTrophy): string => words.achievements.steps(done, all);

export const trophySigns = (
  trophies: readonly HallTrophy[],
  spotsOf: GreatHall["spotsOf"],
  choose: (thing: HallThing) => void,
  screen: PlaceScreen,
  { top, foot }: PlaceRoom,
): UiChildren => {
  const { title, count } = SIGN[screen.phone ? "phone" : "desktop"];
  const letters = { ...TYPE.strong, size: title, line: title + 4 };
  const signOf = (thing: HallThing, name: string, under: UiBox | null, metal?: TrophyMetal): UiBox => {
    const sign = column([text(name, outlined(letters), TONE.ink, { lines: 1 }), under], {
      key: `trophy-${thing}`,
      align: "center",
      pad: [2, 6, 2, 6],
      element: {
        tag: "button",
        press: () => choose(thing),
        voice: "click",
        attributes: { "data-trophy": thing, ...(metal && { "data-metal": metal }) },
      },
    });
    const [x, y] = spotsOf(thing, screen).sign;
    const size = sizeWithin(sign, screen.width);
    const left = Math.max(EDGE, Math.min(x - size.width / 2, screen.width - size.width - EDGE));
    return {
      ...sign,
      offset: [
        left,
        Math.max(top, Math.min(y - size.height / 2, foot + (screen.phone ? 0 : BESIDE_BAR) - size.height)),
      ] as const,
    };
  };
  const trophySign = (trophy: HallTrophy): UiBox[] => {
    const { place, metal, fresh } = trophy;
    const style = outlined({ ...TYPE.labelStrong, size: count, line: count + 4 });
    const steps = row([text(countOf(trophy), style, METAL_INK[metal], { lines: 1 })]);
    const sign = signOf(place, words.achievements.places[place], steps, metal);
    return fresh.length > 0 ? [sign, newsOn(spotsOf(place, screen).corner, fresh.length)] : [sign];
  };
  return [...trophies.flatMap(trophySign), signOf("seasons", words.hall.seasons.title, row([], { height: count + 4 }))];
};

const newsOn = ([x, y]: readonly [number, number], count: number): UiBox => {
  const mark = badge({ word: String(count), label: words.achievements.fresh });
  const { width = 0, height = 0 } = mark;
  return { ...mark, untouched: true, offset: [x - width / 2, y - height / 2] };
};

export const trophyRows = (trophy: HallTrophy): UiChildren => [
  row(
    [
      text(words.achievements.places[trophy.place], TYPE.heading, TONE.gold, {
        element: { tag: "h2" },
        lines: 1,
        grow: 1,
      }),
      text(countOf(trophy), TYPE.strong, METAL_INK[trophy.metal], { lines: 1 }),
    ],
    { gap: 10, align: "center", pad: [0, 12, 4, 12] },
  ),
  ...trophy.achievements.map((standing) => achievementLine(standing, trophy)),
];

const achievementLine = (standing: HallAchievement, { fresh }: HallTrophy): UiBox => {
  const { name, bestIn, onlyIn } = standing;
  return achievementRow(standing, appLook(), { bare: true, isNew: fresh.includes(name), bestIn, onlyIn });
};

const SEASON_SIGN = 32;
const FIRST_GLORY_SEASON = 1;

const seasonLine = (sign: IconMeaning, title: string, detail?: string, figure?: string): UiBox =>
  listRow({
    key: title,
    lead: [image(iconUrl(sign), SEASON_SIGN)],
    title,
    detail,
    bare: true,
    end:
      figure === undefined
        ? undefined
        : [text(figure, { ...TYPE.strong, size: 20, line: 24 }, TONE.gold, { lines: 1 })],
  });

export const seasonRows = ({ played, rank, glory }: HallSeasons): UiChildren => {
  const said = words.hall.seasons;
  return [
    text(said.title, TYPE.heading, TONE.gold, { element: { tag: "h2" }, lines: 1 }),
    rank
      ? seasonLine("reward", said.rank, words.seasonNamed(rank.season), formatOrdinal(rank.best))
      : seasonLine("reward", said.rank, said.none),
    glory
      ? seasonLine("crown", said.glory, words.seasonNamed(glory.season), formatExact(glory.most))
      : seasonLine("crown", said.glory, said.none),
    glory && seasonLine("crown", said.allTime, said.since(FIRST_GLORY_SEASON), formatExact(glory.allTime)),
    ...played.map((season) => seasonLine("defend", said.played(season))),
  ];
};
