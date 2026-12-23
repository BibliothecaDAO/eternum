import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiNode, UiRows, UiText } from "../ui-node";
import { UiView } from "../ui-view";

const { button, list, listRow } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (node: UiNode) => view.show(() => node);
const controls = () => [...surface.querySelectorAll<HTMLButtonElement>("button")];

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

it("tells whether a row to choose is the one chosen, and answers its press", () => {
  const press = vi.fn();
  show(listRow({ key: "knights", title: "Knights", chosen: true, press }));
  const [choice] = controls();
  expect(choice!.getAttribute("aria-pressed")).toBe("true");
  choice!.click();
  expect(press).toHaveBeenCalledOnce();
});

it("keeps a row's own button beside the button that opens it, never inside", () => {
  const opened = vi.fn();
  const raised = vi.fn();
  show(listRow({ key: "farm", title: "Farm", press: opened, controls: [button("Raise", raised)] }));
  expect(surface.querySelector("button button")).toBeNull();
  controls()
    .find((each) => each.textContent === "Raise")!
    .click();
  expect(raised).toHaveBeenCalledOnce();
  expect(opened).not.toHaveBeenCalled();
});

it("does not answer a row out of reach", () => {
  const press = vi.fn();
  show(listRow({ key: "deep", title: "Deep", disabled: true, press }));
  expect(controls()[0]!.disabled).toBe(true);
  controls()[0]!.click();
  expect(press).not.toHaveBeenCalled();
});

it("opens an address as a link", () => {
  show(listRow({ key: "guide", title: "Guide", href: "https://docs.realms.test/" }));
  expect(surface.querySelector("a")!.getAttribute("href")).toBe("https://docs.realms.test/");
});

it("reads every figure of a row with what it counts, and says which row is the player's own", () => {
  show(
    list({
      key: "board",
      entries: ["Aldric", "Maelis"],
      isOwn: (name) => name === "Maelis",
      rowOf: (name) => ({ key: name, title: name }),
      figuresOf: () => [
        { value: "120", label: "Glory" },
        { value: "3", label: "Sites" },
      ],
      visibleRows: 2,
    }),
  );
  expect([...surface.querySelectorAll("li")].map((row) => row.textContent)).toEqual([
    "Aldric120Glory3Sites",
    "Maelis120Glory3Sites",
  ]);
  expect(surface.querySelector("[data-own]")!.textContent).toContain("Maelis");
});

const wordsIn = (node: UiNode): UiText[] => {
  if (node.kind === "text") return [node];
  return "children" in node ? node.children.filter((each) => !!each).flatMap(wordsIn) : [];
};

it("says a detail whole when the row wraps, on one line when it does not", () => {
  const detailOf = (wraps: boolean) =>
    wordsIn(listRow({ key: "seal", title: "Seal", detail: "Its whole line", wraps })).find(
      ({ text }) => text === "Its whole line",
    );
  expect(detailOf(false)).toHaveProperty("lines", 1);
  expect(detailOf(true)).not.toHaveProperty("lines");
});

it("draws a strong figure in the strong letters, and the figure beside it in the label's", () => {
  const { children } = list({
    key: "worth",
    entries: ["Troops"],
    rowOf: (name) => ({ key: name, title: name }),
    figuresOf: () => [
      { value: "18,000", label: "Now", strong: true },
      { value: "30,000", label: "At most" },
    ],
    visibleRows: 1,
  });
  const drawn = wordsIn((children[0] as UiRows).rowAt(0));
  const styleOf = (value: string) => drawn.find(({ text }) => text === value)?.style;
  expect(styleOf("18,000")).toEqual(APP_LOOK.type.strong);
  expect(styleOf("30,000")).toEqual(APP_LOOK.type.label);
});

it("draws a row's bar under its words, inside the row", () => {
  show(
    listRow({ key: "steps", title: "Steps", detail: "Done", bar: { label: "2 of 5", value: 2, max: 5, segment: 1 } }),
  );
  const meter = surface.querySelector("[data-row] [role=meter]")!;
  expect(meter.getAttribute("aria-label")).toBe("2 of 5");
  expect(meter.getAttribute("aria-valuenow")).toBe("2");
  expect(meter.getAttribute("aria-valuemax")).toBe("5");
});

it("stands a bare row on no ground, lights it under the pointer only when it opens something, and pins none", () => {
  const opens = listRow({ key: "opens", title: "Opens", bare: true, press: () => {} });
  const reads = listRow({ key: "reads", title: "Reads", bare: true });
  expect([opens.height, opens.paint, opens.hover]).toEqual([56, APP_LOOK.bare.rest, APP_LOOK.bare.hover]);
  expect([reads.paint, reads.hover]).toEqual([APP_LOOK.bare.rest, undefined]);
  const board = list({
    key: "board",
    bare: true,
    rowHeight: 42,
    visibleRows: 2,
    entries: ["Ann", "Me"],
    isOwn: (name) => name === "Me",
    rowOf: (name) => ({ key: name, title: name }),
  });
  const rows = board.children[0] as UiRows;
  expect(rows.pinnedRow).toBeNull();
  expect([rows.rowAt(1).pinned, rows.rowAt(1).paint]).toEqual([false, undefined]);
});
