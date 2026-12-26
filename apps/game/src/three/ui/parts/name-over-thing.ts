import type { UiLook } from "../ui-look";
import { column, row, text, type UiBox, type UiColor, type UiElement, type UiTextStyle } from "../ui-node";
import { overSceneOf } from "./over-scene";

export interface NameOverThingOptions {
  key: string;
  name: string;
  overThing: { phone: boolean };
  under: { word: string; ink: UiColor } | null;
  press: () => void;
  attributes?: UiElement["attributes"];
}

const LETTERS = { phone: { name: 14, under: 12 }, desktop: { name: 18, under: 14 } } as const;
const LINE_AIR = 4;

export const nameOverThingOf = (look: UiLook) => {
  const { type, tone } = look;
  const { outlined } = overSceneOf(look);
  const lettersOf = (style: UiTextStyle, size: number) => outlined({ ...style, size, line: size + LINE_AIR });

  return ({ key, name, overThing, under, press, attributes }: NameOverThingOptions): UiBox => {
    const letters = LETTERS[overThing.phone ? "phone" : "desktop"];
    return column(
      [
        text(name, lettersOf(type.strong, letters.name), tone.ink, { lines: 1 }),
        under
          ? text(under.word, lettersOf(type.labelStrong, letters.under), under.ink, { lines: 1 })
          : row([], { height: letters.under + LINE_AIR }),
      ],
      { key, align: "center", pad: [2, 6, 2, 6], element: { tag: "button", press, voice: "click", attributes } },
    );
  };
};
