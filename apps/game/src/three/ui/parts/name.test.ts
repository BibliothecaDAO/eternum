import { gloryTiers } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiView } from "../ui-view";
import { column, row } from "../ui-node";
import type { NameOptions } from "./name";

const LONG = "Aldric of the northern shore and its islands";

const { name } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: NameOptions) => view.show(() => column([name(options)]));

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

it("stands as high whether its unseen crest has one word or several", () => {
  const heightOf = (word: string) => {
    show({ name: "Aldric", press: () => {}, crest: { iconUrl: "/crest.png", name: word, wordless: true } });
    return surface.querySelector("button")!.style.height;
  };
  expect(heightOf("Power")).toBe("24px");
  expect(heightOf("Order of the Titans")).toBe("24px");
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

it("stands higher round a large name", () => {
  show({ name: "Aldric", size: "large", glory: "gold" });
  const frame = surface.querySelector<HTMLElement>("[data-glory-tier]")!;
  expect(parseFloat(frame.style.height)).toBe(APP_LOOK.type.title.size + 6);
});

it("sets a large name smaller before it cuts it, inside its frame too", () => {
  const cutIn = (size: "regular" | "large", width: number) => {
    const given = size === "large" ? "YSABEAU" : "YSABEAU OF THE HALL";
    view.show(() => column([row([name({ name: given, size, glory: "legend" })], { width })]));
    return surface.querySelectorAll("[data-cut-words]").length;
  };
  expect([cutIn("large", 110), cutIn("regular", 110)]).toEqual([0, 1]);
});
