import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { NOTHING_DRAWN } from "@/testing/nothing-drawn";

import { tip, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import { portraitOf } from "./portrait";

const portrait = portraitOf(APP_LOOK);
let view: UiView;
let surface: HTMLElement;

const show = (node: UiNode) => view.show(() => column([node], { align: "start" }));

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

it("says nothing beside a name, whatever it draws", () => {
  show(portrait(null, false, 40, { initial: "R" }));
  expect(surface.textContent).toBe("");
  expect(surface.querySelector("[aria-label]")).toBeNull();
});

it("greys and dims a faded face alone", () => {
  const faceOf = (node: UiNode): UiNode[] =>
    node.kind === "image" ? [node] : node.kind === "box" ? node.children.flatMap(faceOf) : [];
  expect(faceOf(portrait("/knight.webp", false, 48, { faded: true }))).toEqual([
    expect.objectContaining({ grey: true, opacity: 0.5 }),
  ]);
  expect(faceOf(portrait("/knight.webp", false, 48))[0]).not.toHaveProperty("grey");
});

it("rings a plain face with a thin round line it fills, and the chosen one with a wide one", () => {
  const drawnOf = (chosen: boolean) => {
    const plates: { width: number; border: number | undefined; radius: number; cut: boolean }[] = [];
    const faces: number[] = [];
    show(portrait("/knight.webp", false, 60, { press: () => {}, label: "Knight", chosen }));
    view.draw({
      ...NOTHING_DRAWN,
      plate: (_x, _y, width, _height, { borderWidth, radius = 0, rendered }) =>
        void plates.push({
          width,
          border: borderWidth,
          radius: Math.min(radius, width / 2),
          cut: rendered !== undefined,
        }),
      image: (_x, _y, { width }) => void faces.push(width),
    });
    return { plates, faces };
  };
  expect(drawnOf(false)).toEqual({ plates: [{ width: 60, border: 2, radius: 30, cut: false }], faces: [56] });
  expect(drawnOf(true)).toEqual({ plates: [{ width: 60, border: 5, radius: 30, cut: false }], faces: [50] });
});

it("stands a troop in a hexagon, plain when it has no side, and a player in a round ring", () => {
  const groundOf = (side?: "own" | "none") => {
    const drawn: (string | undefined)[] = [];
    show(portrait("/knight.webp", false, 40, { side }));
    view.draw({ ...NOTHING_DRAWN, plate: (_x, _y, _width, _height, { rendered }) => void drawn.push(rendered?.url) });
    return drawn;
  };
  const { own, button } = APP_LOOK.disc;
  expect([groundOf("own"), groundOf("none"), groundOf()]).toEqual([
    [own.rest.rendered!.url],
    [button.rest.rendered!.url],
    [undefined],
  ]);
});

it("tells its corner marks", () => {
  show(
    portrait("/knight.webp", true, 40, {
      marks: {
        bottomRight: { iconUrl: "/sword.webp", label: "Beats Archers", size: 20 },
        topLeft: { iconUrl: "/veil.webp", label: "Veil", size: 20 },
      },
    }),
  );
  const told = [...surface.querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute("aria-label"));
  expect(told).toEqual(["Veil", "Beats Archers"]);
});

it("is one of several to choose from, and says which is chosen", () => {
  const press = vi.fn();
  show(
    column([
      portrait("/knight.webp", false, 40, { press, label: "Knight", chosen: true }),
      portrait("/mage.webp", false, 40, { press, label: "Mage", chosen: false }),
    ]),
  );
  const faces = [...surface.querySelectorAll<HTMLElement>("button")];
  expect(faces.map((face) => [face.getAttribute("aria-label"), face.getAttribute("aria-checked")])).toEqual([
    ["Knight", "true"],
    ["Mage", "false"],
  ]);
  faces[1]!.click();
  expect(press).toHaveBeenCalledOnce();
});

it("opens its tip on a press", () => {
  show(portrait("/knight.webp", false, 40, { label: "Knight", tip: tip({ title: "Beats Archers" }) }));
  const face = surface.querySelector<HTMLButtonElement>('button[aria-label="Knight"]')!;
  expect(face.disabled).toBe(false);
  expect(face.querySelector('[role="tooltip"]')!.textContent).toBe("Beats Archers");
});
