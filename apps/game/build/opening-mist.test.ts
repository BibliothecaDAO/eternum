import { afterEach, expect, it, vi } from "vitest";

import type { MistNews, MistOrder } from "../src/opening-mist/mist-worker";
import { openingMistScript } from "./opening-mist";

const root = document.documentElement;
const shell = () => document.getElementById("boot-shell")!;
const isScreenLifted = () => "opens" in shell().dataset;
const hasMist = () => "mist" in shell().dataset;
const nextTurn = () => Promise.resolve();

const openPage = async ({ drawsApart = true, isStill = false } = {}) => {
  const asked: MistOrder[] = [];
  let tell = (_news: MistNews) => {};
  const ended = vi.fn<() => void>();
  class Drawing {
    onmessage: ((news: { data: MistNews }) => void) | null = null;
    terminate = ended;
    constructor() {
      tell = (data) => this.onmessage?.({ data });
    }
    postMessage(order: MistOrder) {
      asked.push(order);
    }
  }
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
  document.body.innerHTML = '<div id="boot-shell"><canvas></canvas></div>';
  if (drawsApart) Object.assign(document.querySelector("canvas")!, { transferControlToOffscreen: () => ({}) });
  new Function(await openingMistScript())();
  root.dataset.bootState = "app-ready";
  await nextTurn();
  return { asked, tell, ended };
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
  expect(document.querySelector("canvas")).toBeNull();
  expect(shell().dataset.mist).toBe("gone");
});

it("tells the page when its mist is drawn whole, and still bursts it", async () => {
  const { tell } = await openPage();
  tell("drawn");
  expect(shell().dataset.mist).toBe("");
  tell("whole");
  expect(shell().dataset.mist).toBe("whole");
  await lift();
  expect([isScreenLifted(), hasMist()]).toEqual([true, true]);
  tell("cleared");
  expect(shell().dataset.mist).toBe("gone");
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
