import { afterEach, expect, it, vi } from "vitest";

import { MIST_OPENING } from "../src/opening-mist/events";
import type { MistNews, MistOrder } from "../src/opening-mist/mist-worker";
import { mountBootShell } from "../src/testing/boot-shell";
import { openingMistScript } from "./opening-mist";

const root = document.documentElement;
const shell = () => document.getElementById("boot-shell")!;
const isScreenLifted = () => "opens" in shell().dataset;
const hasMist = () => "mist" in shell().dataset;
const nextTurn = () => Promise.resolve();

const openPage = async ({ drawsApart = true, isStill = false } = {}) => {
  class Drawing {
    asked: MistOrder[] = [];
    onmessage: ((news: { data: MistNews }) => void) | null = null;
    terminate = vi.fn<() => void>();
    constructor() {
      drawings.push(this);
    }
    postMessage(order: MistOrder) {
      this.asked.push(order);
    }
  }
  const drawings: Drawing[] = [];
  vi.stubGlobal("Worker", Drawing);
  vi.stubGlobal("matchMedia", () => ({ matches: isStill }));
  vi.stubGlobal(
    "URL",
    class extends URL {
      static revokeObjectURL = vi.fn();
      static createObjectURL = () => "blob:mist";
    },
  );
  root.dataset.bootState = "booting";
  root.dataset.bootCover = "opening";
  root.style.setProperty("--boot-share", "0.1");
  mountBootShell();
  if (drawsApart)
    for (const canvas of document.querySelectorAll("canvas"))
      Object.assign(canvas, { transferControlToOffscreen: () => ({}) });
  new Function(await openingMistScript())();
  root.dataset.bootState = "app-ready";
  await nextTurn();
  const [mist] = drawings;
  return {
    asked: mist?.asked ?? [],
    tell: (data: MistNews) => mist?.onmessage?.({ data }),
    ended: mist?.terminate,
  };
};

const lift = async () => {
  delete root.dataset.bootCover;
  await nextTurn();
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  for (const mark of ["bootState", "bootCover"]) delete root.dataset[mark];
  root.removeAttribute("style");
});

it.each([true, false])("signals a single reveal only after activation (%s)", async (hasBeenActive) => {
  vi.stubGlobal("navigator", { userActivation: { hasBeenActive } });
  const revealed = vi.fn();
  document.addEventListener(MIST_OPENING, revealed);
  try {
    await openPage();
    expect(revealed).not.toHaveBeenCalled();
    await lift();
    root.style.setProperty("--boot-share", "1");
    await nextTurn();
    expect(revealed).toHaveBeenCalledTimes(hasBeenActive ? 1 : 0);
  } finally {
    document.removeEventListener(MIST_OPENING, revealed);
  }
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

it("keeps the meter current without a graphics worker", async () => {
  await openPage({ drawsApart: false });
  root.style.setProperty("--boot-share", "0.62");
  await nextTurn();
  expect(shell().querySelector('[role="meter"]')?.getAttribute("aria-valuenow")).toBe("62");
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
