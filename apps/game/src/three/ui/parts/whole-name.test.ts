import { beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";

import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { textWidth } from "../ui-type";

const drawn = (name: string, room: number, { air = 0, onTwoLines = false } = {}) =>
  kitOf(APP_LOOK).name({ name, room, air, most: 20, tint: APP_LOOK.tone.ink, titled: true, onTwoLines });
const written = (name: string, room: number, options?: { air?: number; onTwoLines?: boolean }) =>
  drawn(name, room, options).children.flatMap((line) =>
    line && line.kind === "text"
      ? [{ text: line.text, style: line.style, width: textWidth(line.text, line.style) }]
      : [],
  );

beforeEach(() => giveTestPageAnInterfaceSurface());

it("writes a short name in one line at its full size", () => {
  expect(written("Ivo", 200)).toMatchObject([{ text: "Ivo", style: { size: 20 } }]);
});

it.each([false, true])("makes the letters smaller first (its page: %s)", (onTwoLines) => {
  const room = textWidth("Aldric", written("Aldric", 1_000)[0]!.style) * 0.8;
  const [line, second] = written("Aldric", room, { onTwoLines });
  expect(line!.text).toBe("Aldric");
  expect(line!.style.size).toBeLessThan(20);
  expect(second).toBeUndefined();
});

it.each(["Aldric_of_the_Shore", "WWWWWWWWWWWWWWWWWWW", "aldricofthelongshore"])(
  "gives %s one line in a list: 12 px, then …",
  (name) => {
    const [line, second] = laidOutLines(drawn(name, 72), 72);
    expect(second).toBeUndefined();
    expect(line).toMatchObject({ value: name, size: 12, lines: [expect.stringMatching(/^[^…]+…$/)] });
  },
);

it.each(["Aldric_of_the_Shore", "WWWWWWWWWWWWWWWWWWW"])(
  "never cuts %s on its player's own page, whose every letter stands in the room",
  (name) => {
    const lines = written(name, 72, { onTwoLines: true });
    expect(lines.map(({ text }) => text).join("")).toBe(name);
    expect(Math.max(...lines.map(({ width }) => width))).toBeLessThanOrEqual(72);
  },
);

it.each([
  ["AldricOfTheLongShore", 72, ["AldricOfThe", "LongShore"]],
  ["Aldric_of_the_Shore", 72, ["Aldric_of_", "the_Shore"]],
  ["AldricOfTheLongShore", 62, ["AldricOfTh", "eLongShore"]],
])("breaks %s in %i px where a word starts, unless a half would not fit there", (name, room, halves) => {
  expect(written(name, room, { onTwoLines: true }).map(({ text, style }) => [text, style.size])).toEqual(
    halves.map((half) => [half, 12]),
  );
});

it("leaves the air it is asked for at the end of one line, and gives two lines the whole room", () => {
  const room = written("Aldric", 1_000)[0]!.width;
  expect(written("Aldric", room, { air: 10 })[0]!.width).toBeLessThanOrEqual(room - 10);
  expect(written("Aldric_of_the_Shore", 72, { air: 10, onTwoLines: true })).toEqual(
    written("Aldric_of_the_Shore", 72, { onTwoLines: true }),
  );
});
