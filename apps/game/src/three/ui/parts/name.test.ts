import { gloryTierName, gloryTiers } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { UiLayout, type UiPlaced } from "../ui-layout";
import { APP_LOOK, LEAST_TITLE } from "../ui-look";
import { UiView } from "../ui-view";
import { column, row } from "../ui-node";
import type { NameOptions } from "./name";
import type { NamePlateOptions } from "./name-plate";

const LONG = "Aldric of the northern shore and its islands";

const { name } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: NameOptions | NamePlateOptions) => view.show(() => column([name(options)]));

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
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

it("frames a name in its Glory's tier, spoken after it, and leaves the seal and the row's height outside", () => {
  show({ name: "Aldric", seal: { iconUrl: "/seal.png", label: "Seal" }, glory: "legend" });
  const frame = surface.querySelector<HTMLElement>('[data-glory-tier="legend"]')!;
  expect(frame.textContent).toBe("AldricLegend");
  expect(frame.style.height).toBe("22px");
  expect(frame.querySelector("[data-seal-holder]")).toBeNull();
  show({ name: "Aldric" });
  expect([surface.querySelector("[data-glory-tier]"), surface.textContent]).toEqual([null, "Aldric"]);
});

it("cuts a long name inside its frame", () => {
  const long = name({ name: LONG, glory: "legend" });
  view.show(() => column([row([long], { width: 120 })]));
  expect(parseFloat(surface.querySelector<HTMLElement>("[data-glory-tier]")!.style.width)).toBe(120);
});

const framedIn = (width: number, given: string, glory: NameOptions["glory"]) => {
  view.show(() => column([row([name({ name: given, portraitUrl: null, glory })], { width })]));
  const frame = surface.querySelector<HTMLElement>("[data-glory-tier]")!;
  const letters = [...frame.querySelectorAll<HTMLElement>("*")].find((each) => each.textContent === given)!;
  return [frame, letters].map(({ style }) => parseFloat(style.width));
};

it.each(gloryTiers.map(({ id }) => id))("gives a name it would cut the room its %s ends took", (glory) => {
  expect(framedIn(165, LONG, glory)).toEqual([129, 115]);
});

it.each(gloryTiers.map(({ id }) => id))("keeps the whole %s frame round a name that fits", (glory) => {
  expect(framedIn(165, "Canzi", glory)).toEqual(framedIn(400, "Canzi", glory));
});

const placedText = (placed: UiPlaced, words: string): UiPlaced | undefined =>
  placed.node.kind === "text" && placed.node.text === words
    ? placed
    : placed.children.map((each) => placedText(each, words)).find((each) => each !== undefined);

it("sets a large name smaller before it cuts it, inside its frame too", () => {
  const lettersIn = (width: number) => {
    const drawn = row([name({ name: "YSABEAU", size: "large", glory: "legend" })], { width });
    const layout = new UiLayout(
      () => ({ first: 0, held: null }),
      () => drawn,
    );
    const { lines, node } = placedText(layout.place(drawn, 0, 0, width, 40), "YSABEAU")!;
    return { lines, size: node.kind === "text" ? node.style.size : 0 };
  };
  const [roomy, narrow] = [lettersIn(400), lettersIn(110)];
  expect([roomy.lines, narrow.lines]).toEqual([["YSABEAU"], ["YSABEAU"]]);
  expect(narrow.size).toBeLessThan(roomy.size);
  expect(narrow.size).toBeGreaterThanOrEqual(LEAST_TITLE);
});

it("names a player on their plate whole, with the rank their ring shows", () => {
  const plate = { width: 164, phone: true };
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
