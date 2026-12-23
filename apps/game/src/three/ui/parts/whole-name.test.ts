import { beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { textWidth } from "../ui-type";

const written = (name: string, room: number) =>
  kitOf(APP_LOOK)
    .name({ name, room, most: 20, tint: APP_LOOK.tone.ink, titled: true })
    .children.flatMap((line) =>
      line && line.kind === "text"
        ? [{ text: line.text, style: line.style, width: textWidth(line.text, line.style) }]
        : [],
    );

beforeEach(() => giveTestPageAnInterfaceSurface());

it("writes a short name in one line at its full size", () => {
  expect(written("Ivo", 200)).toMatchObject([{ text: "Ivo", style: { size: 20 } }]);
});

it("makes the letters smaller before it takes a second line", () => {
  const [line, second] = written("Aldric", textWidth("Aldric", written("Aldric", 1_000)[0]!.style) * 0.8);
  expect(line!.text).toBe("Aldric");
  expect(line!.style.size).toBeLessThan(20);
  expect(second).toBeUndefined();
});

it.each(["Aldric_of_the_Shore", "WWWWWWWWWWWWWWWWWWW"])(
  "never cuts %s, whose every letter stands in the room",
  (name) => {
    const lines = written(name, 72);
    expect(lines.map(({ text }) => text).join("")).toBe(name);
    expect(Math.max(...lines.map(({ width }) => width))).toBeLessThanOrEqual(72);
  },
);
