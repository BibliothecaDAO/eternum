import type { PlaceScreen } from "@/three/launcher/place";
import { button, listRow, notice, plate, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, stack, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { type AspectChoice, aspectRow } from "../aspects/aspect-row";
import { goldPlate } from "../gold-plate";
import { outlined, shade } from "../place-dressing";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { placeFrame } from "../place-frame";
import type { Purse } from "../use-purse";
import { typingField } from "../windows/window-kit";

export type FoundingMode = "realm" | "free";

export interface FoundingFacts {
  purse: Purse | null;
  open: (path: string) => void;
  mode: { chosen: FoundingMode; choose: (mode: FoundingMode) => void } | null;
  home: { name: string; line: string; bonus: string | null; pictureUrl: string; change: (() => void) | null } | null;
  aspects: AspectChoice | null;
  line: string | null;
  linkWallet: (() => void) | null;
  failure: PlaceFailure | null;
  refusal: string | null;
  realmNumber: { value: string; type: (value: string) => void; line: string } | null;
  create: { note: string; press: (() => void) | null };
}

const FOOT = 24;
const WIDTH = 440;
const MARGIN = 24;

const homePlate = ({ name, line, bonus, pictureUrl, change }: NonNullable<FoundingFacts["home"]>, width: number) =>
  plate(
    column(
      [
        listRow({
          key: "home",
          pictureUrl,
          title: name,
          detail: line,
          end: change ? [button(words.launcherFounding.change, change)] : undefined,
        }),
        bonus && text(bonus, TYPE.strong, TONE.gold, { align: "center" }),
      ],
      {
        width,
        gap: 4,
        pad: [8, 12, 10, 12],
      },
    ),
  );

export const foundingScreen = (facts: FoundingFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { mode, home, aspects, line, linkWallet, failure, refusal, realmNumber, create } = facts;
  const inside = Math.min(WIDTH, width - MARGIN);
  const foot = column(
    [
      failure && failurePlate(failure),
      refusal !== null && notice({ tint: "bad", line: refusal, urgent: true }),
      mode &&
        plate(
          tabs({
            label: words.homeStep.title,
            face: "boxed",
            choices: [
              { key: "realm" as const, label: words.launcherFounding.myRealm },
              { key: "free" as const, label: words.launcherFounding.freeRealm },
            ],
            chosen: mode.chosen,
            choose: mode.choose,
          }),
        ),
      home && homePlate(home, inside),
      aspects && aspectRow(aspects, phone),
      realmNumber &&
        plate(
          column(
            [
              typingField({ label: words.realmNumber, value: realmNumber.value, onType: realmNumber.type }),
              text(realmNumber.line, TYPE.label, TONE.muted),
            ],
            { width: inside, gap: 6, pad: [10, 12, 10, 12] },
          ),
        ),
      line !== null &&
        text(line, outlined(TYPE.label), TONE.ink, {
          align: "center",
          element: { tag: "p", attributes: { role: "status" } },
        }),
      linkWallet && button(words.homeStep.linkWallet, linkWallet, { kind: "quiet", size: "small" }),
      goldPlate(
        {
          word: words.launcherFounding.create,
          note: create.note,
          press: create.press ?? (() => {}),
          busy: create.press === null,
        },
        screen,
      ),
    ],
    { gap: 10, align: "center", width: inside },
  );
  return placeFrame(
    {
      title: words.homeStep.title,
      purse: phone ? null : facts.purse,
      open: facts.open,
      body: stack(
        [
          shade(width, 120, "top", 0.4),
          stack([shade(width, 340, "foot", 0.7)], { width, height, align: "end", silent: true }),
          stack([foot], { width, height, pad: [0, 0, FOOT, 0], align: "end", justify: "center" }),
        ],
        { width, height },
      ),
    },
    screen,
  );
};
