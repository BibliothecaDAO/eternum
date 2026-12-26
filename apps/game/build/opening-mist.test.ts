import { afterEach, expect, it, vi } from "vitest";

import type { MarkNews, MarkOrder } from "../src/opening-mist/mark-worker";
import type { MistNews, MistOrder } from "../src/opening-mist/mist-worker";
import { openingMistScript } from "./opening-mist";

const root = document.documentElement;
const shell = () => document.getElementById("boot-shell")!;
const isScreenLifted = () => "opens" in shell().dataset;
const hasMist = () => "mist" in shell().dataset;
const nextTurn = () => Promise.resolve();

const openPage = async ({ drawsApart = true, isStill = false } = {}) => {
  class Drawing {
    asked: (MistOrder | MarkOrder)[] = [];
    onmessage: ((news: { data: MistNews | MarkNews }) => void) | null = null;
    terminate = vi.fn<() => void>();
    constructor() {
      drawings.push(this);
    }
    postMessage(order: MistOrder | MarkOrder) {
      this.asked.push(order);
    }
  }
  const drawings: Drawing[] = [];
  vi.stubGlobal("Worker", Drawing);
  vi.stubGlobal("matchMedia", () => ({ matches: isStill }));
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = () => "blob:mist";
    },
  );
  root.dataset.bootState = "booting";
  root.dataset.bootCover = "opening";
  root.style.setProperty("--boot-share", "0.1");
  document.body.innerHTML = `<div id="boot-shell"><canvas class="boot-shell__mist"></canvas><div class="boot-shell__mark">
    <img alt="Realms" /><canvas data-drawn-from="/mark.json"></canvas></div></div>`;
  if (drawsApart)
    for (const canvas of document.querySelectorAll("canvas"))
      Object.assign(canvas, { transferControlToOffscreen: () => ({}) });
  new Function(await openingMistScript())();
  root.dataset.bootState = "app-ready";
  await nextTurn();
  const [mist, mark] = drawings;
  return {
    asked: mist?.asked ?? [],
    tell: (data: MistNews) => mist?.onmessage?.({ data }),
    ended: mist?.terminate,
    mark: { asked: mark?.asked ?? [], tell: (data: MarkNews) => mark?.onmessage?.({ data }), ended: mark?.terminate },
  };
};

const lift = async () => {
  delete root.dataset.bootCover;
  await nextTurn();
};

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  for (const mark of ["bootState", "bootCover"]) delete root.dataset[mark];
  root.removeAttribute("style");
});

it("keeps the mist shut until everything has loaded, then bursts it once and gives its drawing back", async () => {
  const { asked, tell, ended } = await openPage();
  tell("drawn");
  root.style.setProperty("--boot-share", "0.99");
  await nextTurn();
  expect(isScreenLifted()).toBe(false);
  expect(asked.at(-1)).toEqual({ share: 0.99 });
  await lift();
  expect([isScreenLifted(), hasMist()]).toEqual([true, true]);
  expect(asked.at(-1)).toEqual({ opens: true });
  tell("cleared");
  expect(ended).toHaveBeenCalledOnce();
  expect(document.querySelector(".boot-shell__mist")).toBeNull();
  expect(shell().dataset.mist).toBe("gone");
});

it("fills the logo with gold as far as the loading has come, then lets it leave with the screen", async () => {
  const { mark } = await openPage();
  expect(shell().dataset.mark).toBe("unlit");
  expect(mark.asked[0]).toMatchObject({ mark: `${location.origin}/mark.json` });
  mark.tell("drawn");
  expect(shell().dataset.mark).toBe("drawn");
  root.style.setProperty("--boot-share", "0.6");
  await nextTurn();
  expect(mark.asked.at(-1)).toEqual({ share: 0.6 });
  await lift();
  expect(mark.asked.at(-1)).toEqual({ opens: true });
  mark.tell("gone");
  expect(mark.ended).toHaveBeenCalledOnce();
  expect(shell().dataset.mark).toBeUndefined();
});

it("rests the logo between its frames once the mist finds the device slow", async () => {
  const { tell, mark } = await openPage();
  tell("drawn");
  expect(mark.asked).not.toContainEqual({ rests: true });
  tell("slow");
  expect(mark.asked.at(-1)).toEqual({ rests: true });
  expect(hasMist()).toBe(true);
});

it.each([
  ["cannot draw it", {}, true],
  ["asks for less motion", { isStill: true }, false],
  ["cannot draw apart from the page", { drawsApart: false }, false],
])("shows the flat logo in full gold where the device %s", async (_, device, isTried) => {
  const { mark } = await openPage(device);
  mark.tell("gone");
  expect([mark.asked.length > 0, "mark" in shell().dataset]).toEqual([isTried, false]);
});

it("shuts the mist again when the screen is asked for before it has burst", async () => {
  const { asked, tell } = await openPage();
  tell("drawn");
  await lift();
  root.dataset.bootCover = "failed";
  await nextTurn();
  expect(isScreenLifted()).toBe(false);
  expect(asked.at(-1)).toEqual({ opens: false });
});

it("covers a later page with no mist left to burst", async () => {
  const { tell } = await openPage();
  tell("drawn");
  await lift();
  tell("cleared");
  root.dataset.bootCover = "opening";
  await nextTurn();
  expect([isScreenLifted(), hasMist()]).toEqual([false, false]);
  await lift();
  expect(isScreenLifted()).toBe(true);
});

it("never covers again a page that opened before its mist was drawn", async () => {
  const { tell, ended } = await openPage();
  await lift();
  tell("drawn");
  expect([isScreenLifted(), hasMist()]).toEqual([true, false]);
  expect(ended).toHaveBeenCalledOnce();
});

it.each([
  ["cannot draw apart from the page", { drawsApart: false }],
  ["asks for less motion", { isStill: true }],
])("lifts the screen with no burst where the device %s", async (_, device) => {
  const { tell } = await openPage(device);
  if ("isStill" in device) tell("drawn");
  await lift();
  expect([isScreenLifted(), hasMist()]).toEqual([true, false]);
});
