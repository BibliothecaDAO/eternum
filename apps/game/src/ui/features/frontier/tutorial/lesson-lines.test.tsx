import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { measureWithServedLetters } from "@/testing/served-letters";
import { framePlaces } from "@/three/game-ui/frame-places";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { ELLIPSIS, everyWordIsWhole } from "@/three/ui/ui-type";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";

import { OPENING, OPENING_MOMENTS, type OpeningMoment } from "../opening/opening";
import { OPENING_RULES } from "../opening/opening-fixtures";
import { OpeningNotice } from "../opening/opening-notice";

const NARROW_PHONE = 360 - 2 * 8;

let root: Root;

beforeAll(() => {
  giveTestPageAnInterfaceSurface();
  measureWithServedLetters();
  root = createRoot(document.createElement("div"));
});
afterAll(() => act(() => root.unmount()));

const OpenSheet = ({ label }: { label: string }) => {
  useMarkFrameOpen(label);
  return null;
};

const cutOn = (moment: OpeningMoment, status: "showing" | "completed", sheet?: string): string[] => {
  act(() =>
    root.render(
      <>
        {sheet && <OpenSheet key={sheet} label={sheet} />}
        <OpeningNotice
          lesson={{
            moment,
            rules: OPENING_RULES,
            status,
            phone: true,
            dismiss: () => {},
            skipAll: () => {},
            show: moment === "attack" ? () => {} : undefined,
          }}
        />
      </>,
    ),
  );
  const drawn = framePlaces
    .partIn("lesson")!
    .build({ width: NARROW_PHONE, height: 740, look: hudLook("frontier", true) });
  return laidOutLines(column([drawn]), NARROW_PHONE)
    .filter(({ value, lines }) => lines.join(" ").includes(ELLIPSIS) || !everyWordIsWhole(value, lines))
    .map(({ lines }) => lines.join(" / "));
};

const asked = (moment: OpeningMoment): string | undefined => {
  const spec = OPENING[moment];
  return "asks" in spec ? spec.asks?.sheet : undefined;
};

it.each(OPENING_MOMENTS)("says every line of the %s lesson whole on a phone 360 wide", (moment) => {
  expect(cutOn(moment, "showing")).toEqual([]);
  expect(cutOn(moment, "completed")).toEqual([]);
  expect(cutOn(moment, "showing", "Another sheet")).toEqual([]);
  expect(cutOn(moment, "showing", asked(moment))).toEqual([]);
});
