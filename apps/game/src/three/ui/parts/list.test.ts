import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiBox, type UiNode, type UiRows, type UiText } from "../ui-node";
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
  view = new UiView(surface, appViewStyle());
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

it("gives a row's name the room its short figure leaves beside a longer one, the figures ending together", () => {
  const entries = [
    { name: "Power", value: "Charm 6.5% today" },
    { name: "Fragments of the Veil", value: "13" },
  ];
  const figures = (value: string) => [{ value, label: "", strong: true }];
  const drawn = list({
    key: "worths",
    entries,
    rowOf: ({ name }) => ({ key: name, title: name }),
    figuresOf: ({ value }) => figures(value),
    visibleRows: 2,
  });
  show(column([drawn], { width: 200 }));
  expect(surface.querySelector("[data-cut-words]")).toBeNull();
  const endOf = (value: string) => {
    let end = 0;
    let part = [...surface.querySelectorAll("span")].find(({ textContent }) => textContent === value)!.parentElement;
    for (; part && part !== surface; part = part.parentElement) end += parseFloat(part.style.left || "0");
    const cell = [...surface.querySelectorAll("span")].find(({ textContent }) => textContent === value)!;
    return end + parseFloat(cell.style.left) + parseFloat(cell.style.width);
  };
  expect(endOf("13")).toBeCloseTo(endOf("Charm 6.5% today"), 0);
});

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
  expect(rows.rowAt(1)).toMatchObject({ pinned: false, paint: undefined });
});

it("stands a line lower than a row over each part, its rows counted as one list", () => {
  const board = list({
    key: "board",
    bare: true,
    visibleRows: 4,
    entries: ["Ann", "Bo", "Cy"],
    lineOver: (index) => ({ 0: "First part", 1: "Second part" })[index],
    rowOf: (name) => ({ key: name, title: name }),
  });
  show(board);
  expect(surface.textContent).toBe("First partAnnSecond partBoCy");
  const counted = [...surface.querySelectorAll("li")].map((row) => [
    row.getAttribute("aria-posinset"),
    row.getAttribute("aria-setsize"),
  ]);
  expect(counted).toEqual([
    ["1", "3"],
    ["2", "3"],
    ["3", "3"],
  ]);
  const [line, run] = board.children as [UiBox, UiRows];
  expect(line.height).toBeLessThan(run.rowHeight);
});

const parted = (first: number, second: number) =>
  list({
    key: "board",
    bare: true,
    visibleRows: 4.5,
    entries: [
      ...Array.from({ length: first }, (_, index) => `First ${first - index}`),
      ...Array.from({ length: second }, (_, index) => `Second ${second - index}`),
    ],
    lineOver: (index) => ({ 0: "First part", [first]: "Second part" })[index],
    rowOf: (name) => ({ key: name, title: name, press: () => {} }),
  });

it("scrolls past a part longer than the view to the last row of the next", () => {
  show(column([parted(20, 20)]));
  for (let turn = 0; turn < 40; turn++) {
    surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 50, clientX: 20, clientY: 40, cancelable: true }));
    view.advance(10);
  }
  surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 1_000_000, clientX: 20, clientY: 40, cancelable: true }));
  view.advance(10);
  expect([...surface.querySelectorAll("li")].at(-1)!.textContent).toBe("Second 1");
});

it("keeps the row a player stands on when a new one arrives in the part above", () => {
  show(parted(1, 2));
  const stoodOn = controls().find((each) => each.closest("li")!.textContent === "Second 2")!;
  stoodOn.focus();
  show(parted(2, 2));
  expect(stoodOn.isConnected).toBe(true);
  expect(document.activeElement).toBe(stoodOn);
});
