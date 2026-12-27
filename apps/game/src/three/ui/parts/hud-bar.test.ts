import { beforeAll, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { stack } from "../ui-node";

beforeAll(giveTestPageAnInterfaceSurface);

const kit = kitOf(APP_LOOK);

it("gives each door its own hit area and keeps the selected one lit", () => {
  const press = vi.fn();
  const element = { tag: "button", press } as const;
  const first = { key: "one", word: "One", iconUrl: "a", width: 92, element };
  const second = { key: "two", word: "Two", arrowUrl: "b", width: 124, chosen: true, element };
  const bar = kit.stoneBar([first, second], { height: 68 });
  expect(bar.width).toBe(216);
  const [base, left, right, line] = bar.children;
  expect(base).toMatchObject({ width: 216, height: 68 });
  expect(left).toMatchObject({ offset: [0, 0], width: 92, height: 68, hover: APP_LOOK.bare.hover });
  expect(right).toMatchObject({
    offset: [92, 0],
    width: 124,
    height: 68,
    paint: { fill: APP_LOOK.surface.light.chosen.fill },
  });
  expect(right).not.toHaveProperty("hover", APP_LOOK.bare.hover);
  expect(line).toMatchObject({ untouched: true, offset: [91.25, 8] });
  right?.element?.press?.();
  expect(press).toHaveBeenCalledOnce();
});

it("keeps a news count above its own cell and leaves room for more digits", () => {
  const mark = { face: "news", word: "3" } as const;
  const cells = ["a", "b"].map((key) => ({ key, inside: stack([]), width: 90, badge: mark }));
  const bar = kit.stoneBar(cells, { height: 68 });
  expect(bar.children.slice(-2)).toMatchObject([
    { offset: [51, -11], untouched: true },
    { offset: [161, -11], untouched: true },
  ]);
  expect(kit.badge({ ...mark, word: "123" }).width).toBeGreaterThan(22);
  expect(kit.badge({ word: "3" }).paint).not.toEqual(kit.badge(mark).paint);
});
