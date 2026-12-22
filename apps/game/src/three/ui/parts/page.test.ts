import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, text, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import type { UiPageSize } from "./page";

const { page, doorPage } = kitOf(APP_LOOK);
const PHONE: UiPageSize = { width: 390, height: 844, phone: true };
const DESKTOP: UiPageSize = { width: 1440, height: 900, phone: false };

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

const show = (node: UiNode) => view.show(() => node);
const line = (value: string) => text(value, APP_LOOK.type.body, APP_LOOK.tone.ink);
const topOf = (value: string): number => {
  let top = 0;
  const words = [...surface.querySelectorAll<HTMLElement>("span, h1, h2")].find((one) => one.textContent === value)!;
  for (let one: HTMLElement | null = words; one && one !== surface; one = one.parentElement)
    top += parseFloat(one.style.top) || 0;
  return top;
};

it("ends a page on its links, real addresses that the page follows itself", () => {
  const follow = vi.fn();
  const links = [{ word: "Terms", href: "/terms" }];
  show(
    page(
      {
        title: "News",
        body: () => [line("Body")],
        footer: { columns: [{ title: "Legal", links }], line: "Owner", follow },
      },
      DESKTOP,
    ),
  );

  expect(surface.querySelector("h1")?.textContent).toBe("News");
  const link = surface.querySelector<HTMLAnchorElement>('section[aria-label="Legal"] a')!;
  expect(link.getAttribute("href")).toBe("/terms");
  link.click();
  expect(follow).toHaveBeenCalledWith("/terms");
  expect(topOf("Terms")).toBeGreaterThan(topOf("Body"));
});

it("keeps the foot in sight under a page longer than the screen, above the phone's home bar", () => {
  const long = () => [column([line("Body")], { height: 3000 })];
  show(page({ body: long, foot: line("Play") }, PHONE));
  const without = topOf("Play");
  expect(without).toBeLessThan(PHONE.height);

  show(page({ body: long, foot: line("Play") }, { ...PHONE, footInset: 34 }));
  expect(topOf("Play")).toBe(without - 34);
});

it("tells the body the width that is left to it", () => {
  const widths: number[] = [];
  const body = ({ width }: UiPageSize) => {
    widths.push(width);
    return [];
  };
  page({ body }, PHONE);
  page({ body }, DESKTOP);
  page({ body }, { ...DESKTOP, width: 2560 });
  expect(widths).toEqual([358, 1360, 1600]);
});

it.each([
  ["a phone", PHONE],
  ["a computer", DESKTOP],
])("opens a door on %s with its title and body, and closes it from its cross", (_, size) => {
  const close = vi.fn();
  const mark = { url: "/mark.webp", width: 480, height: 445 };
  const closing = { label: "Close", iconUrl: "/close.webp", close };
  show(doorPage({ mark, title: "Enter", line: "Free", body: () => [line("Body")], closing }, size));

  expect(surface.querySelector("h2")?.textContent).toBe("Enter");
  expect(topOf("Body")).toBeGreaterThan(topOf("Enter"));
  surface.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
  expect(close).toHaveBeenCalledTimes(1);
});
