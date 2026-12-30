import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { NOTHING_DRAWN } from "@/testing/nothing-drawn";

import { appViewStyle, panel, shelf } from "../ui-kit";
import { column, image } from "../ui-node";
import { UiView } from "../ui-view";

const WIDTH = 600;

let view: UiView;
let surface: HTMLElement;
let chosen: number;
const choose = vi.fn((index: number) => {
  chosen = index;
});

const show = (count: number, inSight = 6) =>
  view.show(() =>
    column([
      shelf({
        key: "skins",
        label: "Skins",
        width: WIDTH,
        gap: 0,
        inSight,
        count,
        chosen,
        cards: (cardWidth) =>
          Array.from({ length: count }, (_, index) =>
            panel({
              key: `skin-${index}`,
              face: "bare",
              width: cardWidth,
              height: 80,
              label: String(index),
              press: () => choose(index),
              body: [image(`/${index}.webp`, 40)],
            }),
          ),
      }),
    ]),
  );

const settle = () => {
  for (let frame = 0; frame < 5; frame += 1) view.advance(10);
};

const inSight = () => {
  const seen: number[] = [];
  let moved = 0;
  view.draw({
    ...NOTHING_DRAWN,
    moved: ({ x }, draw) => {
      moved += x;
      draw();
      moved -= x;
    },
    image: (x, _y, { url, width }, clip) => {
      if (x >= clip.left && x + width <= clip.right && x + moved >= 0 && x + moved + width <= WIDTH)
        seen.push(Number(url.slice(1, -5)));
    },
  });
  return seen;
};

const card = (index: number) => surface.querySelector<HTMLElement>(`[aria-label="${index}"]`)!;

const drag = (pointerType: "mouse" | "touch", on: HTMLElement, across: number, down = 0) => {
  const send = (type: string, share: number, timeStamp: number) => {
    const [clientX, clientY] = [300 + across * share, 40 + down * share];
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType,
      clientX,
      clientY,
    });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    on.dispatchEvent(event);
  };
  send("pointerdown", 0, 0);
  for (let step = 1; step <= 10; step += 1) send("pointermove", step / 10, step * 16);
  send("pointerup", 1, 1_000);
  on.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  settle();
};

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  chosen = 0;
  choose.mockClear();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
});

afterEach(() => {
  view.dispose();
  surface.remove();
});

it("shows every card at once while they all fit, and stays where it is", () => {
  show(6);
  expect(inSight()).toEqual([0, 1, 2, 3, 4, 5]);
  drag("mouse", card(3), -300);
  expect(inSight()).toEqual([0, 1, 2, 3, 4, 5]);
});

it("opens with the chosen card in sight, however far along it is", () => {
  chosen = 17;
  show(30);
  expect(inSight()).toContain(17);
});

it.each(["mouse", "touch"] as const)("follows a %s drag along it, and does not take it for a press", (pointer) => {
  show(30);
  expect(inSight()).toContain(0);
  drag(pointer, card(3), -250);
  expect(inSight()).not.toContain(0);
  expect(inSight()).toContain(5);
  expect(choose).not.toHaveBeenCalled();
});

it("takes a press on a card, even when the mouse slips a little", () => {
  show(30);
  drag("mouse", card(2), 3, 12);
  expect(choose.mock.calls).toEqual([[2]]);
});

it("runs to its last card and back under the wheel", () => {
  show(30);
  const wheel = (deltaY: number) => {
    card(3).dispatchEvent(
      new WheelEvent("wheel", { deltaY, clientX: 300, clientY: 40, bubbles: true, cancelable: true }),
    );
    settle();
  };
  wheel(100_000);
  expect(inSight()).toContain(29);
  wheel(-100_000);
  expect(inSight()).toContain(0);
});

it("steps from card to card with the arrows and jumps to its ends, each in sight", () => {
  show(30);
  const press = (key: string) => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    settle();
    return document.activeElement!.getAttribute("aria-label");
  };
  card(0).focus();
  expect(press("ArrowRight")).toBe("1");
  expect(press("End")).toBe("29");
  expect(press("ArrowRight")).toBe("29");
  expect(press("ArrowLeft")).toBe("28");
  expect(press("Home")).toBe("0");
});

it("fades only the end that hides more cards", () => {
  const ends = () => {
    const faded = new Set<string>();
    view.draw({
      ...NOTHING_DRAWN,
      moved: (_by, draw) => draw(),
      image: (_x, _y, _node, { fade }) => {
        if (fade && fade.before > 0) faded.add("start");
        if (fade && fade.after > 0) faded.add("end");
      },
    });
    return [...faded].toSorted();
  };
  show(6);
  expect(ends()).toEqual([]);
  show(30);
  expect(ends()).toEqual(["end"]);
  drag("touch", card(3), -250);
  expect(ends()).toEqual(["end", "start"]);
});

it("centres a middle choice between two visible neighbours on a narrow shelf", () => {
  chosen = 2;
  show(6, 3);
  settle();
  const edges: number[] = [];
  view.draw({
    ...NOTHING_DRAWN,
    moved: ({ x }, draw) => {
      edges.push(x);
      draw();
    },
  });
  expect(edges).toEqual([-300]);
});
