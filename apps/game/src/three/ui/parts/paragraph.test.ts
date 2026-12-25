import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, image, type UiBox, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";

const { paragraph } = kitOf(APP_LOOK);

let surface: HTMLElement;
let view: UiView;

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

it("stops at the lines it is given", () => {
  const parts = ["A sentence that is far too long to stand on two lines of a page this narrow, whatever it says."];
  show(paragraph({ parts }), 120);
  const whole = parseFloat(said().style.height);
  show(paragraph({ parts, lines: 2 }), 120);
  expect(parseFloat(said().style.height)).toBe(2 * APP_LOOK.type.body.line);
  expect(whole).toBeGreaterThan(2 * APP_LOOK.type.body.line);
});

it("sets a drawn picture between its words, on their line", () => {
  show(paragraph({ parts: ["Krump attacked ", { drawn: image("/golem.png", 16) }, "Runegrasp"] }));
  expect(said().textContent).toBe("Krump attacked Runegrasp");
  expect(parseFloat(said().style.height)).toBe(APP_LOOK.type.body.line);
});

it("shows that it can be pressed under the mouse, and which one is lit", () => {
  const pressed = paragraph({ parts: ["hold"], press: vi.fn() });
  expect(pressed.hover).toEqual({ fill: APP_LOOK.hover });
  expect(paragraph({ parts: ["hold"] }).hover).toBeUndefined();
  const lit = paragraph({ parts: ["hold"], press: vi.fn(), lit: true });
  const [bar] = lit.children as UiBox[];
  expect([bar!.width, bar!.paint]).toEqual([3, { fill: APP_LOOK.tone.gold }]);
  expect(lit.paint).toEqual(pressed.paint);
});
