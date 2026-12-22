import type { PlaceScreen } from "@/three/launcher/place";
import { button, figure, plate, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { type CountdownParts, words } from "@/ui/design-system/kit/words";

import { type AspectChoice, aspectRow } from "../aspects/aspect-row";
import { goldPlate } from "../gold-plate";
import { bigTitle, outlined, shade } from "../place-dressing";
import { failurePlate, type PlaceFailure } from "../place-failure";

export interface BeforeFacts {
  title: string;
  left: CountdownParts;
  clock: string;
  aspects: AspectChoice;
  keptName: string | null;
  failure: PlaceFailure | null;
  invite: { href: string; press: () => void };
  rehearsal: { word: string; press: (() => void) | null } | null;
  askCode: () => void;
  back: { href: string; press: () => void };
}

const UNITS = ["days", "hours", "minutes", "seconds"] as const satisfies readonly (keyof CountdownParts)[];
const CELL = { phone: 78, desktop: 88, height: 56 };
const EDGE = { phone: 12, desktop: 16 };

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
  const { aspects, keptName, failure, invite, rehearsal, askCode, back } = facts;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const foot = column(
    [
      failure && failurePlate(failure),
      column(
        [
          aspectRow(aspects, phone),
          keptName !== null && text(keptName, outlined(TYPE.strong), TONE.gold, { lines: 1 }),
        ],
        { gap: 6, align: "center" },
      ),
      goldPlate({ word: words.referrals.invite, note: words.referrals.reward, ...invite }, screen),
      row(
        [
          rehearsal &&
            button(rehearsal.word, rehearsal.press ?? (() => {}), {
              iconUrl: iconUrl("play"),
              disabled: rehearsal.press === null,
            }),
          button(words.launcherBefore.sealCode, askCode, { iconUrl: iconUrl("final-seal") }),
        ],
        { gap: 8 },
      ),
    ],
    { gap: 14, align: "center" },
  );
  return stack(
    [
      shade(width, 280, "top", 0.6),
      stack([shade(width, 340, "foot", 0.75)], { width, height, align: "end", silent: true }),
      stack(
        [
          column([bigTitle(facts.title, { phone, tint: "lilac" }), countdown(facts, phone)], {
            gap: 6,
            align: "center",
          }),
        ],
        {
          width,
          pad: [phone ? 60 : 28, 0, 0, 0],
          justify: "center",
        },
      ),
      stack([foot], { width, height, pad: [0, 0, edge, 0], align: "end", justify: "center" }),
      row([button(words.back, back.press, { href: back.href })], { pad: [edge, edge, edge, edge] }),
    ],
    { width, height },
  );
};
