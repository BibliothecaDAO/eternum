import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { measureWithServedLetters } from "@/testing/served-letters";
import { framePlaces } from "@/three/game-ui/frame-places";
import { hudLook } from "@/three/ui/hud-look";
import { column, type UiNode } from "@/three/ui/ui-node";
import { ELLIPSIS, everyWordIsWhole } from "@/three/ui/ui-type";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";

import { OPENING, OPENING_MOMENTS, screenOf, type OpeningMoment } from "../opening/opening";
import { OPENING_RULES } from "../opening/opening-fixtures";
import { OpeningNotice } from "../opening/opening-notice";

const NARROW_PHONE = 360 - 2 * 8;

let root: Root;

beforeAll(() => {
  giveTestPageAnInterfaceSurface();
  measureWithServedLetters();
});
afterAll(() => act(() => root.unmount()));

const OpenSheet = ({ label }: { label: string }) => {
  useMarkFrameOpen(label);
  return null;
};

const teach = (moment: OpeningMoment, status: "showing" | "completed", sheet?: string): void => {
  act(() => root?.unmount());
  root = createRoot(document.createElement("div"));
  const show = moment === "attack" ? () => {} : undefined;
  const onMap = screenOf(moment) !== "realm";
  const lesson = {
    moment,
    rules: OPENING_RULES,
    status,
    phone: true,
    onMap,
    dismiss: () => {},
    skipAll: () => {},
    show,
  };
  act(() =>
    root.render(
      <>
        {sheet && <OpenSheet label={sheet} />}
        <OpeningNotice lesson={lesson} />
      </>,
    ),
  );
};

const drawnLesson = (): UiNode =>
  framePlaces.partIn("lesson")!.build({ width: NARROW_PHONE, height: 740, look: hudLook("frontier", true) });

const pressIn = (node: UiNode, label: string): boolean => {
  if (node.element?.label === label && node.element.press) {
    node.element.press();
    return true;
  }
  return node.kind === "box" && node.children.some((child) => pressIn(child, label));
};
const press = (label: string): boolean => {
  let pressed = false;
  act(() => {
    pressed = pressIn(drawnLesson(), label);
  });
  return pressed;
};

const expectWhole = (...said: string[]): void => {
  const texts = laidOutLines(column([drawnLesson()]), NARROW_PHONE);
  expect(texts.map(({ value }) => value)).toEqual(expect.arrayContaining(said));
  const cut = texts.filter(({ value, lines }) => lines.join(" ").includes(ELLIPSIS) || !everyWordIsWhole(value, lines));
  expect(cut.map(({ lines }) => lines.join(" / "))).toEqual([]);
};

const confirmedTitle = (moment: OpeningMoment): string | undefined =>
  moment in words.opening.completed
    ? words.opening.completed[moment as keyof typeof words.opening.completed].title
    : undefined;

it.each(OPENING_MOMENTS)("says every line of the %s lesson whole on a phone 360 wide", (moment) => {
  const title = words.opening.titles[moment](OPENING_RULES);
  teach(moment, "showing");
  expectWhole(title);
  if (moment === "attack") press(words.opening.showEnemy);
  expect(press(words.opening.showLesson)).toBe(true);
  expectWhole(title, words.opening.lines[moment](OPENING_RULES));
  teach(moment, "completed");
  expectWhole(confirmedTitle(moment) ?? title);
  teach(moment, "showing", "Another sheet");
  expectWhole(title);
  const spec = OPENING[moment];
  if (!("asks" in spec)) return;
  teach(moment, "showing", spec.asks.sheet);
  expectWhole(title, spec.asks.line(OPENING_RULES));
});
