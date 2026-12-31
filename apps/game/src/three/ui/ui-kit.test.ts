import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { HUD_COLORS, HUD_SHEET } from "@/tokens";
import design from "../constants/kit/look.json";
import { posterOf } from "./poster";
import { button, dayMark, iconButton, kitOf, panel } from "./ui-kit";
import { UiLayout, type UiPlaced } from "./ui-layout";
import { colorOf, column, row, type UiBox, type UiText } from "./ui-node";
import { APP_LOOK } from "./ui-look";

const drawing = (url: string) =>
  new DOMParser().parseFromString(decodeURIComponent(url.split(",")[1]!), "image/svg+xml");

it("keeps the day marks in the same colors as the HUD figures", () => {
  const fill = (effect: "boon" | "bane") =>
    drawing(dayMark("Traveller", effect)).querySelector("path")?.getAttribute("fill");
  expect([fill("boon"), fill("bane")]).toEqual([HUD_SHEET.good, HUD_SHEET.bad]);
});

it("matches the shared portrait rim on the day poster", () => {
  const portrait = posterOf(APP_LOOK).rimmedPortrait("/portrait.webp", 80, null);
  expect(portrait.children[0]).toMatchObject({ paint: { fill: colorOf(HUD_COLORS.peach) } });
});

it("uses the chosen silk and the same full chevron for all phone offer layers", () => {
  const { silk, glass, sheen } = kitOf(APP_LOOK).eventStage.offerBanner(358, true);
  const layers = [silk, glass, sheen].map(({ url }) => drawing(url));
  const outlines = layers.map((layer) => layer.querySelector("path")?.getAttribute("d"));
  expect(outlines).toEqual(Array(3).fill("M1 12L12 1H342L357 68L342 135H12L1 124Z"));
  expect(layers.slice(0, 2).map((layer) => layer.querySelector("#cloth stop")?.getAttribute("stop-color"))).toEqual([
    design.court.offerSilk,
    design.court.glass.foot,
  ]);
});

it("names a panel by its title, or by a label it does not draw, and lights the chosen one", () => {
  const drawn = [panel({ title: "Race", body: [] }), panel({ label: "Bane", chosen: true, body: [] })];
  expect(drawn.map(({ element, paint, children }) => [element!.label, paint, children.filter(Boolean).length])).toEqual(
    [
      ["Race", APP_LOOK.surface.card.rest, 2],
      ["Bane", APP_LOOK.surface.card.chosen, 1],
    ],
  );
});

it("lights a selected bare row with the chosen tab face", () => {
  const selected = panel({ face: "bare", chosen: true, press: () => {}, body: [] });
  expect(selected.paint).toEqual(APP_LOOK.surface.tab.chosen);
  expect(selected.hover).toBeUndefined();
});

it("is a named section, a link or a button turned off, as it is told", () => {
  const press = () => {};
  const close = () => {};
  const drawn = [
    panel({ face: "quiet", section: true, label: "Orders", layer: { modal: false, close }, body: [] }),
    panel({ face: "button", href: "/wiki", voice: "click", body: [] }),
  ];
  expect(drawn.map(({ element }) => element)).toEqual([
    { tag: "section", label: "Orders", layer: { modal: false, close } },
    { tag: "a", href: "/wiki", voice: "click" },
  ]);
  const off = panel({ face: "quiet", press, disabled: true, body: [] });
  expect([off.element, off.hover]).toEqual([{ tag: "button", attributes: { disabled: "" } }, undefined]);
  const waiting = panel({ face: "quiet", edge: "gold", edgeWidth: 2, body: [] });
  expect(waiting.paint!.borderWidth).toBe(2);
});

it("plays the same click for a primary action with or without a visible word", () => {
  const press = () => {};
  const round = iconButton("Reroll", "/refresh.png", press, { kind: "primary" });
  expect(round.element).toMatchObject({ label: "Reroll", press, voice: "click" });
});

it("takes no press on a round button turned off, and shows it off", () => {
  const { element, hover, children } = iconButton("Reroll", "/refresh.png", () => {}, { disabled: true });
  expect([element, hover]).toEqual([{ tag: "button", label: "Reroll", attributes: { disabled: "" } }, undefined]);
  expect(children[0]).toMatchObject({ opacity: 0.45 });
});

it("says more on a button than it draws", () => {
  const { element, children } = button("$9.99", () => {}, { spoken: "Buy the Seal, $9.99" });
  expect(element!.label).toBe("Buy the Seal, $9.99");
  expect(children.filter(Boolean)).toMatchObject([{ kind: "text", text: "$9.99" }]);
});

it("shows a button with nothing to do yet as waiting, one turned off as off, and leaves a link its way", () => {
  const states = [
    button("Begin", null),
    button("Off", null, { disabled: true }),
    button("Away", null, { href: "/profile" }),
  ].map(({ element }) => ({
    tag: element!.tag,
    presses: element!.press !== undefined,
    off: element!.attributes?.disabled,
    waits: element!.attributes?.["aria-busy"],
  }));
  expect(states).toEqual([
    { tag: "button", presses: false, off: "", waits: "true" },
    { tag: "button", presses: false, off: "", waits: undefined },
    { tag: "a", presses: false, off: undefined, waits: undefined },
  ]);
});

it.each([
  ["alone", {}, (each: UiBox) => row([each]), 400, "spoken"],
  ["small", { size: "small" }, (each: UiBox) => row([each]), 400, "spoken"],
  ["with an icon", { iconUrl: "/attack.webp" }, (each: UiBox) => row([each]), 400, "spoken"],
  ["where room is short", {}, (each: UiBox) => row([{ ...each, shrink: true }]), 60, "spoken"],
  ["across a column", {}, (each: UiBox) => column([each]), 400, "written"],
  ["growing", { grow: 1 }, (each: UiBox) => row([each]), 400, "written"],
  ["large where room is short", { size: "large" }, (each: UiBox) => column([each]), 240, "written smaller"],
  ["with sides of its own", {}, (each: UiBox) => row([{ ...each, pad: [0, 12, 0, 10] }]), 400, "spoken"],
] as const)(
  "keeps a button's room while it waits, its word beside the ring only where that room holds it: %s",
  (_, options, standing, width, word) => {
    giveTestPageAnInterfaceSurface();
    const [rests, waits] = [{}, { busy: "Check your wallet" }].map((busy) => {
      const parent = standing(button("Pay", () => {}, { ...options, ...busy }));
      const layout = new UiLayout(
        () => ({ first: 0, held: null }),
        () => parent,
      );
      return layout.place(parent, 0, 0, width, 80, "parent").children[0]!;
    });
    const [room, over] = waits!.children;
    const [ring, told] = over!.children[0]!.children;
    expect([waits!.x, waits!.width]).toEqual([rests!.x, rests!.width]);
    expect(room!.node).toMatchObject({ silent: true });
    expect(told!.node).toMatchObject({ text: "Check your wallet" });
    const sizeOf = ({ node }: UiPlaced) => (node as UiText).style.size;
    const stands = sizeOf(told!) < sizeOf(rests!.children.at(-1)!) ? "written smaller" : "written";
    expect(told!.width > 0 ? stands : "spoken").toBe(word);
    const middleOf = (first: UiPlaced, last: UiPlaced) => (first.x + last.x + last.width) / 2;
    expect(middleOf(ring!, told!)).toBeCloseTo(middleOf(rests!.children[0]!, rests!.children.at(-1)!));
    expect(ring!.y + ring!.height / 2).toBeCloseTo(waits!.y + waits!.height / 2);
  },
);
