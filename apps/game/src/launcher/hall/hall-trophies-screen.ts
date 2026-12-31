import { formatExact, formatOrdinal } from "@bibliothecadao/types";

import type { GreatHall } from "@/three/launcher/hall";
import type { HallThing } from "@/three/launcher/hall-stands";
import type { TrophyMetal } from "@/three/launcher/hall-trophies";
import type { PlaceScreen } from "@/three/launcher/place";
import { appLook, badge, listRow, name as nameMark, TONE, TYPE } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { image, row, text, type UiBox, type UiChildren, type UiNode, type UiColor } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { achievementRow } from "@/ui/features/frontier/achievements/achievements-screen";
import type { AchievementPlace } from "@bibliothecadao/eternum/game-client";

import { DOCKED_CHAT } from "../windows/chat-size";
import { placeMeasures, type PlaceRoom, STACK_GAP } from "../place-frame";
import { type HallRecord, type HallSeasons, type HallTrophy, TROPHY_PLACES } from "./hall-record";

const EDGE = 6;

const SIGN_GAP = 6;

type SignUnder = { word: string; ink: UiColor } | null;

const METAL_INK: Record<TrophyMetal, UiColor> = {
  stone: [0.93, 0.92, 0.9, 1],
  bronze: [1, 0.92, 0.83, 1],
  silver: [0.9, 0.94, 1, 1],
  gold: [1, 0.92, 0.6, 1],
};

const countOf = ({ done, all }: HallTrophy): string => words.achievements.steps(done, all);

export const trophySigns = (
  record: HallRecord | null,
  spotsOf: GreatHall["spotsOf"],
  choose: (thing: HallThing) => void,
  screen: PlaceScreen,
  { top, foot }: PlaceRoom,
): UiChildren => {
  const lowest = screen.phone ? foot : screen.height - placeMeasures(false).foot - DOCKED_CHAT.strip - STACK_GAP;
  const signOf = (thing: HallThing, name: string, under: SignUnder, metal?: TrophyMetal): UiBox => {
    const sign = nameMark({
      key: `trophy-${thing}`,
      name,
      under,
      press: () => choose(thing),
      attributes: { "data-trophy": thing, ...(metal && { "data-metal": metal }) },
      overThing: { phone: screen.phone },
    });
    const [x, y] = spotsOf(thing, screen).sign;
    const size = sizeWithin(sign, screen.width);
    const left = Math.max(EDGE, Math.min(x - size.width / 2, screen.width - size.width - EDGE));
    return {
      ...sign,
      offset: [left, Math.max(top, Math.min(y - size.height / 2, lowest - size.height))] as const,
    };
  };
  const seasons = signOf("seasons", words.hall.seasons.title, null);
  const trophySign = (place: AchievementPlace): UiBox[] => {
    const trophy = record?.trophies.find((each) => each.place === place);
    if (!trophy) return [besideSign(signOf(place, words.achievements.places[place], null), seasons, screen.width)];
    const { metal, fresh } = trophy;
    const steps = { word: countOf(trophy), ink: METAL_INK[metal] };
    const sign = besideSign(signOf(place, words.achievements.places[place], steps, metal), seasons, screen.width);
    return fresh.length > 0 ? [sign, newsOn(spotsOf(place, screen).corner, fresh.length)] : [sign];
  };
  return [...TROPHY_PLACES.flatMap(trophySign), seasons];
};

const besideSign = (sign: UiBox, middle: UiBox, width: number): UiBox => {
  const [left, top] = sign.offset!;
  const [middleLeft, middleTop] = middle.offset!;
  const size = sizeWithin(sign, width);
  const middleSize = sizeWithin(middle, width);
  const sharesLine = top < middleTop + middleSize.height && middleTop < top + size.height;
  if (!sharesLine) return sign;
  const isOnLeft = left + size.width / 2 < middleLeft + middleSize.width / 2;
  const clear = isOnLeft
    ? Math.max(EDGE, Math.min(left, middleLeft - SIGN_GAP - size.width))
    : Math.min(width - size.width - EDGE, Math.max(left, middleLeft + middleSize.width + SIGN_GAP));
  return { ...sign, offset: [clear, top] };
};

const newsOn = ([x, y]: readonly [number, number], count: number): UiBox => {
  const mark = badge({ word: String(count), label: words.achievements.fresh });
  const { width = 0, height = 0 } = mark;
  return { ...mark, untouched: true, offset: [x - width / 2, y - height / 2] };
};

const paneTitle = (title: string, count?: UiNode): UiBox =>
  row([text(title, TYPE.heading, TONE.gold, { element: { tag: "h2" }, lines: 1, grow: 1 }), count], {
    gap: 10,
    align: "center",
    pad: [0, 12, 4, 12],
  });

export const trophyRows = (trophy: HallTrophy, phone: boolean): UiChildren => [
  paneTitle(
    words.achievements.places[trophy.place],
    text(countOf(trophy), TYPE.strong, METAL_INK[trophy.metal], { lines: 1 }),
  ),
  ...trophy.achievements.map((standing) =>
    achievementRow(standing, appLook(), {
      bare: true,
      isNew: trophy.fresh.includes(standing.name),
      bestIn: standing.bestIn,
      seasonUnder: phone,
    }),
  ),
];

const SEASON_SIGN = 32;
const FIRST_GLORY_SEASON = 1;

const seasonLine = (sign: IconMeaning, title: string, detail?: string, figure?: string): UiBox =>
  listRow({
    key: title,
    lead: [image(courtIcon(sign), SEASON_SIGN)],
    title,
    detail,
    bare: true,
    end: figure === undefined ? undefined : [text(figure, TYPE.strongLarge, TONE.gold, { lines: 1 })],
  });

export const seasonRows = ({ played, rank, glory }: HallSeasons): UiChildren => {
  const said = words.hall.seasons;
  return [
    paneTitle(said.title),
    rank
      ? seasonLine("reward", said.rank, words.seasonNamed(rank.season), formatOrdinal(rank.best))
      : seasonLine("reward", said.rank, said.none),
    glory
      ? seasonLine("crown", said.glory, words.seasonNamed(glory.season), formatExact(Math.floor(glory.most)))
      : seasonLine("crown", said.glory, said.none),
    glory && seasonLine("crown", said.allTime, said.since(FIRST_GLORY_SEASON), formatExact(Math.floor(glory.allTime))),
    ...played.map((season) => seasonLine("defend", said.played(season))),
  ];
};
