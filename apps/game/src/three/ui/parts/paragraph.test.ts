import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";

const { paragraph } = kitOf(APP_LOOK);

let surface: HTMLElement;
let view: UiView;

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

const show = (node: UiNode, width = 600) => view.show(() => column([column([node], { width })], { align: "start" }));
const said = () => surface.querySelector("p")!;

it("is read as one sentence, whatever stands inside it", () => {
  show(
    paragraph({
      parts: [
        "Pay ",
        { bold: "40 LORDS" },
        " to ",
        { word: "Dana", tint: "gold" },
        " at ",
        { link: "the Shop", href: "/shop" },
        ".",
      ],
    }),
  );
  expect(said().textContent).toBe("Pay 40 LORDS to Dana at the Shop.");
});

it("folds where the line ends, and stands taller for it", () => {
  const long = paragraph({ parts: ["One line that is far too long to stand on a narrow page in one piece."] });
  show(long, 2000);
  const oneLine = parseFloat(said().style.height);
  show(long, 120);
  expect(parseFloat(said().style.height)).toBeGreaterThan(oneLine);
});

it("sends an outside link to its address and lets the page follow its own", () => {
  const press = vi.fn();
  const parts = [{ link: "Guide", href: "https://docs.example/guide" }, " or ", { link: "Shop", href: "/shop", press }];
  show(paragraph({ parts }));
  const [guide, shop] = [...said().querySelectorAll("a")];
  expect(guide!.getAttribute("href")).toBe("https://docs.example/guide");
  expect(guide!.getAttribute("target")).toBe("_blank");
  shop!.click();
  expect(press).toHaveBeenCalledTimes(1);
});

it("is one button when it can be pressed", () => {
  const press = vi.fn();
  show(paragraph({ parts: ["Ask ", { word: "Dana", tint: "accent" }], press }));
  const button = surface.querySelector("button")!;
  expect(button.textContent).toBe("Ask Dana");
  button.click();
  expect(press).toHaveBeenCalledOnce();
});
