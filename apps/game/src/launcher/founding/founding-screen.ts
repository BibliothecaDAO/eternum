import type { PlaceScreen } from "@/three/launcher/place";
import { bigButton, button, listRow, notice, tabs, TONE, TYPE, typingField, panel } from "@/three/ui/ui-kit";
import { column, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { type AspectChoice, aspectRow } from "../aspects/aspect-row";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { insidePanel, placeBanner, type PlaceDoors, placeUnderHead } from "../place-frame";
import type { Purse } from "../use-purse";

export type FoundingMode = "realm" | "free";

export interface FoundingFacts {
  purse: Purse | null;
  ways: PlaceDoors;
  mode: { chosen: FoundingMode; choose: (mode: FoundingMode) => void } | null;
  home: { name: string; line: string; bonus: string | null; pictureUrl: string; change: (() => void) | null } | null;
  aspects: AspectChoice | null;
  line: string | null;
  linkWallet: (() => void) | null;
  failure: PlaceFailure | null;
  refusal: string | null;
  realmNumber: { value: string; type: (value: string) => void; line: string } | null;
  create: { note: string; press: (() => void) | null; disabled: boolean } | null;
}

const FOOT = 10;
const SHEET_ROOM = [6, 6, 6, 6] as const;
const CLEAR_OF_BOLTS = 12;
const LINE_SIDES = [0, 8, 0, 8] as const;
const WIDTH = 440;
const MARGIN = 16;

const homeRows = ({ name, line, bonus, pictureUrl, change }: NonNullable<FoundingFacts["home"]>): UiChildren => [
  listRow({
    key: "home",
    pictureUrl,
    title: name,
    detail: line,
    end: change ? [button(words.launcherFounding.change, change)] : undefined,
  }),
  bonus && text(bonus, TYPE.strong, TONE.gold, { align: "center" }),
];

export const foundingScreen = (facts: FoundingFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { mode, home, aspects, line, linkWallet, failure, refusal, realmNumber, create } = facts;
  const inside = Math.min(WIDTH, width - MARGIN);
  const sheetRoom = insidePanel(inside, SHEET_ROOM);
  const plate = failure && failurePlate(failure);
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
    ...(home ? homeRows(home) : []),
    aspects && aspectRow(aspects, phone, sheetRoom),
    realmNumber &&
      column(
        [
          typingField({ label: words.realmNumber, value: realmNumber.value, onType: realmNumber.type }),
          text(realmNumber.line, TYPE.label, TONE.muted),
        ],
        { gap: 4 },
      ),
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
    linkWallet && {
      ...button(words.homeStep.linkWallet, linkWallet, { kind: "quiet", size: "small" }),
      width: sheetRoom - 2 * CLEAR_OF_BOLTS,
    },
  ];
  const sheet =
    rows.some(Boolean) &&
    panel({
      face: "panel",
      label: words.homeStep.title,
      width: inside,
      gap: 6,
      pad: SHEET_ROOM,
      align: "center",
      body: [placeBanner(words.homeStep.title, "rising-roofs", "realm", sheetRoom, phone), ...rows],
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
      body: () => [stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" })],
    },
    screen,
  );
};
