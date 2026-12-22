import { prizeArt } from "@/shell/play/preregistration-prizes";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigTitle, button, chip, figure, outlined, plate, shade, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiColor } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { type CountdownParts, words } from "@/ui/design-system/kit/words";

import { type AspectChoice, aspectRow } from "../aspects/aspect-row";
import { goldPlate } from "../gold-plate";
import { failurePlate, type PlaceFailure } from "../place-failure";

export interface BeforeFacts {
  title: string;
  opens: string;
  registered: string | null;
  isRegistered: boolean;
  left: CountdownParts;
  clock: string;
  aspects: AspectChoice;
  line: string | null;
  failure: PlaceFailure | null;
  lead: { word: string; note?: string; href?: string; press: () => void };
  prizes: (() => void) | null;
  rehearsal: { word: string; press: (() => void) | null } | null;
  askCode: () => void;
  back: { href: string; press: () => void };
}

const UNITS = ["days", "hours", "minutes", "seconds"] as const satisfies readonly (keyof CountdownParts)[];
const CELL = { phone: 78, desktop: 88, height: 56 };
const EDGE = { phone: 12, desktop: 16 };
const CASTLE = { narrow: 40, wide: 44, desktop: 52 };
const NARROW = 380;
const LINES = 720;

const overScene = (line: string, tone: UiColor) => text(line, outlined(TYPE.strong), tone, { lines: 1 });

const linePlate = (line: string, tone: UiColor) =>
  plate(
    column([text(line, TYPE.strong, tone, { align: "center", element: { tag: "p" } })], {
      pad: [8, 14, 8, 14],
      align: "center",
    }),
    { face: "button" },
  );

const grandPrize = (press: () => void, castle: number): UiBox => {
  const { winRealmsNft } = words.preseason;
  return plate(
    row(
      [
        image(prizeArt({ kind: "realms-nft", count: 1 }), castle),
        text(winRealmsNft, TYPE.strong, TONE.gold, { lines: 1 }),
      ],
      {
        gap: 6,
        pad: [4, 8, 4, 8],
        align: "center",
        element: { tag: "button", label: winRealmsNft, voice: "click", press },
      },
    ),
    { face: "button" },
  );
};

const countdown = ({ left, clock }: BeforeFacts, phone: boolean): UiBox =>
  row(
    UNITS.map((unit) =>
      plate(
        figure({
          key: unit,
          width: phone ? CELL.phone : CELL.desktop,
          height: CELL.height,
          value: left[unit],
          caption: words.countdown.units[unit],
          size: "small",
        }),
        { face: "strip" },
      ),
    ),
    { gap: 8, element: { tag: "div", label: clock, attributes: { role: "timer" } } },
  );

export const beforeScreen = (facts: BeforeFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { aspects, line, failure, lead, prizes, rehearsal, askCode, back } = facts;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const foot = column(
    [
      failure && failurePlate(failure),
      aspectRow(aspects, phone),
      line !== null && linePlate(line, facts.isRegistered ? TONE.gold : TONE.ink),
      goldPlate({ wide: true, ...lead }, screen),
      row(
        [
          rehearsal &&
            button(rehearsal.word, rehearsal.press ?? (() => {}), {
              iconUrl: iconUrl("play"),
              disabled: rehearsal.press === null,
            }),
          prizes && grandPrize(prizes, CASTLE[phone ? (width < NARROW ? "narrow" : "wide") : "desktop"]),
          button(words.sealCode.haveCode, askCode, {
            iconUrl: width < NARROW ? undefined : iconUrl("final-seal"),
          }),
        ],
        { gap: 8, align: "center" },
      ),
    ],
    { gap: 12, align: "center", width: Math.min(LINES, width - 2 * edge) },
  );
  return stack(
    [
      shade(width, 280, "top", 0.6),
      stack([shade(width, 340, "foot", 0.75)], { width, height, align: "end", silent: true }),
      stack(
        [
          column(
            [
              bigTitle(facts.title, { phone, tint: "lilac" }),
              overScene(facts.opens, TONE.gold),
              countdown(facts, phone),
              facts.registered !== null && overScene(facts.registered, TONE.ink),
              facts.isRegistered && chip(words.preseason.registered, { iconUrl: iconUrl("check"), tint: "good" }),
            ],
            { gap: 6, align: "center" },
          ),
        ],
        {
          width,
          pad: [phone ? 64 : 24, 0, 0, 0],
          justify: "center",
        },
      ),
      stack([foot], { width, height, pad: [0, 0, edge, 0], align: "end", justify: "center" }),
      row([button(words.back, back.press, { href: back.href })], { pad: [edge, edge, edge, edge] }),
    ],
    { width, height },
  );
};
