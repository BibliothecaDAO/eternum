import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiView } from "../ui-view";
import { column } from "../ui-node";
import type { NameOptions } from "./name";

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
