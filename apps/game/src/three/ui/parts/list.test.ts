import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiNode } from "../ui-node";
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

it("says a detail whole when the row wraps, on one line when it does not", () => {
  const texts = (node: UiNode): UiNode[] =>
    node.kind === "text" ? [node] : "children" in node ? node.children.filter((each) => !!each).flatMap(texts) : [];
  const detailOf = (wraps: boolean) =>
    texts(listRow({ key: "seal", title: "Seal", detail: "Its whole line", wraps })).find(
      (node) => node.kind === "text" && node.text === "Its whole line",
    );
  expect(detailOf(false)).toHaveProperty("lines", 1);
  expect(detailOf(true)).not.toHaveProperty("lines");
});
