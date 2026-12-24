import { prizeArt } from "@/shell/play/preregistration-prizes";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigButton, bigTitle, button, figure, outlined, shade, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiColor } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { type CountdownParts, words } from "@/ui/design-system/kit/words";

import { type AspectChoice, aspectRow } from "../aspects/aspect-row";
import { unknownLinkNotice } from "../invite/invite-card";
import type { GateInvite } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { backPlate, placeMeasures } from "../place-frame";

export interface BeforeFacts {
  title: string;
  opens: string;
  registered: string | null;
  isRegistered: boolean;
  invite: GateInvite | null;
  isLinkUnknown: boolean;
  left: CountdownParts;
  clock: string;
  aspects: AspectChoice;
  line: string | null;
  failure: PlaceFailure | null;
  lead: { word: string; note?: string; href?: string; press: (() => void) | null };
  prizes: (() => void) | null;
  rehearsals: readonly { key: string; word: string; press: (() => void) | null }[];
  askCode: () => void;
  back: { href: string; press: () => void };
}

const UNITS = ["days", "hours", "minutes", "seconds"] as const satisfies readonly (keyof CountdownParts)[];
const CELL = { phone: 78, desktop: 88, height: 56 };
const EDGE = { phone: 12, desktop: 16 };
const CASTLE = { phone: 40, desktop: 52 };
const NARROW = 380;
const LINES = 720;
const SIGN = 18;
const REWARD = 316;
const BACK_PLATE = { phone: 124, desktop: 150 } as const;

const overScene = (line: string, tone: UiColor) => text(line, outlined(TYPE.strong), tone, { lines: 1 });

const ticketLine = (line: string) =>
  text(line, outlined(TYPE.strong), TONE.ink, { align: "center", element: { tag: "p" } });

const signedLine = (signUrl: string, line: string) =>
  row(
    [
      image(signUrl, SIGN),
      text(line, outlined(TYPE.strong), TONE.ink, { align: "center", shrink: true, element: { tag: "p" } }),
    ],
    {
      gap: 6,
      align: "center",
    },
  );

const countdown = ({ left, clock }: BeforeFacts, phone: boolean): UiBox =>
  row(
    UNITS.map((unit) =>
      figure({
        key: unit,
        width: phone ? CELL.phone : CELL.desktop,
        height: CELL.height,
        value: left[unit],
        caption: words.countdown.units[unit],
        size: "small",
        well: true,
      }),
    ),
    { gap: 8, element: { tag: "div", label: clock, attributes: { role: "timer" } } },
  );

const wayBack = (back: BeforeFacts["back"], phone: boolean): UiBox => {
  const { side, top } = placeMeasures(phone);
  return row([backPlate({ ...back, width: BACK_PLATE[phone ? "phone" : "desktop"] }, phone)], { offset: [side, top] });
};

export const waitingScreen = (back: BeforeFacts["back"], { width, height, phone }: PlaceScreen): UiBox =>
  stack(
    [
      stack([overScene(words.chat.loading, TONE.ink)], { width, height, align: "center", justify: "center" }),
      wayBack(back, phone),
    ],
    { width, height },
  );

export const beforeScreen = (facts: BeforeFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { aspects, line, failure, lead, prizes, rehearsals, askCode, back } = facts;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const within = Math.min(LINES, width - 2 * edge);
  const foot = column(
    [
      failure && failurePlate(failure),
      aspectRow(aspects, phone),
      line !== null && ticketLine(line),
      bigButton({ wide: true, ...lead }, screen),
      rehearsals.length > 0 &&
        row(
          rehearsals.map(({ key, word, press }) => ({
            ...button(word, press, { iconUrl: iconUrl("play"), disabled: press === null }),
            key,
          })),
          { gap: 8, wrap: true, justify: "center" },
        ),
      row(
        [
          prizes &&
            button(words.preseason.winRealmsNft, prizes, {
              picture: {
                url: prizeArt({ kind: "realms-nft", count: 1 }),
                size: CASTLE[phone ? "phone" : "desktop"],
              },
              tint: "gold",
            }),
          button(words.sealCode.haveCode, askCode, {
            iconUrl: width < NARROW ? undefined : iconUrl("final-seal"),
            grow: phone ? 1 : undefined,
          }),
        ],
        { gap: 8, align: "center", width: phone ? within : undefined },
      ),
    ],
    { gap: 12, align: "center", width: within },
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
              facts.isRegistered && signedLine(iconUrl("check"), words.preseason.registered),
              facts.isLinkUnknown && unknownLinkNotice(),
              facts.invite && signedLine(iconUrl("people"), facts.invite.line),
              facts.invite?.reward &&
                column([signedLine(iconUrl("fragment"), facts.invite.reward)], {
                  width: Math.min(REWARD, within),
                  align: "center",
                }),
            ],
            { gap: 6, align: "center" },
          ),
        ],
        {
          width,
          pad: [phone ? 64 : 24, edge, 0, edge],
          justify: "center",
        },
      ),
      stack([foot], { width, height, pad: [0, 0, edge, 0], align: "end", justify: "center" }),
      wayBack(back, phone),
    ],
    { width, height },
  );
};
