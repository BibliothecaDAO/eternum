import type { PlaceScreen } from "@/three/launcher/place";
import { heightWithin } from "@/three/ui/ui-layout";
import { read, bigButton, button, listRow, notice, tabs, TONE, TYPE, typingField, panel } from "@/three/ui/ui-kit";
import { column, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { type AspectChoice, aspectRow } from "../aspects/aspect-row";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { insidePanel, type PlaceDoors, placeUnderHead, underHead } from "../place-frame";
import { HOME_PATH } from "../places-route";
import { realmPicture } from "../realm-picture";
import type { Purse } from "../use-purse";

export type FoundingMode = "realm" | "free";

export interface FoundingFacts {
  purse: Purse | null;
  ways: PlaceDoors;
  mode: { chosen: FoundingMode; choose: (mode: FoundingMode) => void } | null;
  home: {
    name: string;
    line: string;
    bonus: string | null;
    map: string | null;
    wonder: string | null;
    change: (() => void) | null;
  } | null;
  aspects: AspectChoice | null;
  line: string | null;
  linkWallet: (() => void) | null;
  failure: PlaceFailure | null;
  refusal: string | null;
  realmNumber: { value: string; type: (value: string) => void; line: string } | null;
  create: { note: string; press: (() => void) | null; disabled: boolean } | null;
}

const FOOT = 10;
const SHEET = { face: "pane", pad: [14, 14, 14, 14] } as const;
const CLEAR_OF_BOLTS = 12;
const LINE_SIDES = [0, 8, 0, 8] as const;
const WIDTH = 440;
const MARGIN = 16;

const homeRows = ({ name, line, bonus, map, wonder, change }: NonNullable<FoundingFacts["home"]>): UiChildren => [
  listRow({
    key: "home",
    ...realmPicture(map),
    pictureSize: 72,
    title: name,
    detail: column(
      [text(line, TYPE.label, TONE.muted), wonder && text(words.homeStep.wonder(wonder), TYPE.label, TONE.gold)],
      { gap: 4 },
    ),
    end: change ? [button(words.launcherFounding.change, change)] : undefined,
  }),
  bonus && text(bonus, TYPE.strong, TONE.gold, { align: "center" }),
];

export const foundingScreen = (facts: FoundingFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { mode, home, aspects, line, linkWallet, failure, refusal, realmNumber, create } = facts;
  const { side, top } = underHead(phone);
  const inside = Math.min(WIDTH, width - MARGIN);
  const sheetRoom = insidePanel(inside, SHEET);
  const plate = failure && failurePlate(failure);
  const body = { width: sheetRoom, gap: 6, align: "center" } as const;
  const owned = column(home ? homeRows(home) : [], body);
  const free = column(
    [
      aspects && aspectRow(aspects, phone, sheetRoom),
      line !== null &&
        column(
          [
            text(line, TYPE.label, TONE.ink, {
              align: "center",
              element: { tag: "p", attributes: { role: "status" } },
            }),
          ],
          { pad: LINE_SIDES },
        ),
    ],
    body,
  );
  const choice = mode
    ? column([mode.chosen === "realm" ? owned : free], {
        width: sheetRoom,
        height: Math.max(heightWithin(owned, sheetRoom), heightWithin(free, sheetRoom)),
        justify: "center",
      })
    : home
      ? owned
      : aspects && free;
  const rows = [
    mode &&
      tabs({
        label: words.homeStep.title,
        phone,
        choices: [
          { key: "realm" as const, label: words.launcherFounding.myRealm },
          { key: "free" as const, label: words.launcherFounding.freeRealm },
        ],
        chosen: mode.chosen,
        choose: mode.choose,
      }),
    create === null && plate,
    choice,
    realmNumber &&
      column(
        [
          typingField({ label: words.realmNumber, value: realmNumber.value, onType: realmNumber.type }),
          text(realmNumber.line, TYPE.label, TONE.muted),
        ],
        { gap: 4 },
      ),
    linkWallet && {
      ...button(words.homeStep.linkWallet, linkWallet, { kind: "quiet", size: "small" }),
      width: sheetRoom - 2 * CLEAR_OF_BOLTS,
    },
  ];
  const sheet =
    rows.some(Boolean) &&
    panel({
      ...SHEET,
      label: words.homeStep.title,
      width: inside,
      gap: 6,
      align: "center" as const,
      body: [!phone && read(words.homeStep.title, "title"), ...rows],
    });
  const foot = column(
    [
      create !== null && plate,
      refusal !== null && notice({ tint: "bad", line: refusal, urgent: true }),
      sheet,
      create &&
        bigButton(
          {
            word: words.launcherFounding.create,
            note: create.note,
            press: create.press,
            disabled: create.disabled,
          },
          screen,
        ),
    ],
    { gap: 6, align: "center", width: inside },
  );
  return placeUnderHead(
    {
      ways: facts.ways,
      purse: facts.purse,
      body: () => [
        {
          ...button(words.launcherVictory.home, () => facts.ways.follow(HOME_PATH), { href: HOME_PATH }),
          offset: [side, top],
        },
        stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" }),
      ],
    },
    screen,
  );
};
