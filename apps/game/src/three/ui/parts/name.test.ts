import { gloryTierName } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";

import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK, LEAST_TITLE } from "../ui-look";
import { UiView } from "../ui-view";
import { column, row, text } from "../ui-node";
import { textWidth } from "../ui-type";
import type { NameOptions } from "./name";
import type { NamePlateOptions } from "./name-plate";

const { name } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: NameOptions | NamePlateOptions) => view.show(() => column([name(options)]));

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
});

afterEach(() => {
  view.dispose();
  surface.remove();
});

it("reads the name, its seal and its crest, a crest drawn without its word too", () => {
  show({ name: "Aldric", seal: { iconUrl: "/seal.png", label: "Holds a seal" }, crest: crestOf(true) });
  expect(surface.textContent).toBe("AldricPower");
  expect(surface.querySelector("[data-seal-holder]")!.getAttribute("aria-label")).toBe("Holds a seal");
});

it("says a name is on its way, and gives none", () => {
  show({
    name: "Lord 04af",
    state: "waiting",
    stateLabel: "On its way",
    seal: { iconUrl: "/seal.png", label: "Seal" },
  });
  const waiting = surface.querySelector('[aria-busy="true"]')!;
  expect(waiting.getAttribute("aria-label")).toBe("On its way");
  expect(surface.textContent).toBe("");
  expect(surface.querySelector("[data-seal-holder]")).toBeNull();
});

it("tells why a name is missing", () => {
  show({ name: "—", state: "unavailable", stateLabel: "Could not read it" });
  expect(surface.querySelector("[title]")!.getAttribute("title")).toBe("Could not read it");
});

it("answers a press where it leads somewhere", () => {
  const press = vi.fn();
  show({ name: "Aldric", press });
  surface.querySelector("button")!.click();
  expect(press).toHaveBeenCalledTimes(1);
});

const crestOf = (wordless: boolean) => ({ iconUrl: "/crest.png", name: "Power", wordless });

it("sets a large name smaller before it cuts it", () => {
  const lettersIn = (width: number) =>
    laidOutLines(row([name({ name: "YSABEAU", size: "large" })], { width }), width)[0]!;
  const [roomy, narrow] = [lettersIn(400), lettersIn(110)];
  expect([roomy.lines, narrow.lines]).toEqual([["YSABEAU"], ["YSABEAU"]]);
  expect(narrow.size).toBeLessThan(roomy.size);
  expect(narrow.size).toBeGreaterThanOrEqual(LEAST_TITLE);
});

const LONG = "AldricOfTheLongShore";

it.each(["small", "regular"] as const)(
  "writes a %s name on one line: smaller first, and only then ending in …",
  (size) => {
    const beside = text("22:19", APP_LOOK.type.label, APP_LOOK.tone.muted);
    const writtenIn = (width: number) =>
      laidOutLines(row([name({ name: LONG, size }), beside], { width, gap: 8 }), width)[0]!;
    const least = textWidth(LONG, { ...APP_LOOK.type.strong, size: 12 });
    const oneLine = writtenIn(least + textWidth("22:19", APP_LOOK.type.label) + 12);
    expect(oneLine.lines).toEqual([LONG]);
    expect(oneLine.size).toBeGreaterThanOrEqual(12);
    const narrow = writtenIn(110);
    expect(narrow).toMatchObject({ size: 12, lines: [expect.stringMatching(/^Aldric.*…$/)] });
  },
);

it("writes a long name in one line on a plate that grows as far as it may, and only then ends it in …", () => {
  const drawnAt = (given: string, most: number) => {
    const plate = name({
      name: given,
      line: "Hall",
      portraitUrl: null,
      tier: undefined,
      plate: { width: 176, most, phone: true },
      href: "/",
      press: vi.fn(),
    });
    const [written] = laidOutLines(plate, plate.width!);
    return { width: plate.width!, ...written! };
  };
  expect(drawnAt("Ivo", 1_000)).toMatchObject({ width: 176, lines: ["Ivo"] });
  const whole = drawnAt(LONG, 1_000);
  expect(whole.lines).toEqual([LONG]);
  expect(whole.width).toBeGreaterThan(176);
  expect(drawnAt(LONG, 180)).toMatchObject({ width: 180, lines: ["AldricOfTheLong…"], size: 12 });
});

it("writes a long name whole on the plate that leads back from its page", () => {
  const plate = name({
    name: LONG,
    arrowUrl: "/back.png",
    spoken: "Back",
    plate: { width: 150, phone: true },
    href: "/",
    press: vi.fn(),
  });
  expect(
    laidOutLines(plate, 150)
      .flatMap(({ lines }) => lines)
      .join(""),
  ).toBe(LONG);
});

it("names a player on their plate whole, with the rank their ring shows", () => {
  const plate = { width: 164, most: 164, phone: true };
  show({
    name: "Aldric_of_the_Shore",
    line: "Hall",
    portraitUrl: null,
    tier: "gold",
    plate,
    href: "/",
    press: vi.fn(),
  });
  const door = surface.querySelector("a")!;
  expect(door.getAttribute("aria-label")).toBe(`Aldric_of_the_Shore, ${gloryTierName("gold")}, Hall`);
  expect(door.textContent).toContain("Aldric_of_the_Shore");
});
