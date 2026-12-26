import { expect } from "vitest";

import { placeMeasures } from "@/launcher/place-frame";
import { launcherLayers } from "@/three/game-ui/game-layers";
import { settled } from "./launcher-page";
import { areApart, stoodAt } from "./stood-at";

export const COMPUTER_WINDOWS = [
  [1280, 680],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [1280, 1024],
] as const;

export const expectChatBeside = async (page: HTMLElement, others: () => (HTMLElement | null | undefined)[]) => {
  const strip = () => page.querySelector<HTMLElement>("[data-chat-strip]")!;
  const pane = () => page.querySelector<HTMLElement>("[data-chat-pane]");
  const standsClear = (chat: HTMLElement) =>
    others().forEach((other) => {
      expect(other).toBeInstanceOf(HTMLElement);
      const [mine, theirs] = [stoodAt(chat), stoodAt(other!)];
      expect(areApart(mine, theirs), JSON.stringify({ mine, theirs })).toBe(true);
    });
  await settled(() => expect(strip()).not.toBeNull());
  const foot = launcherLayers.pageSize.height / launcherLayers.scale - placeMeasures(false).foot;
  expect(stoodAt(strip()).foot).toBeCloseTo(foot, 0);
  standsClear(strip());
  strip().click();
  await settled(() => expect(pane()).not.toBeNull());
  expect(stoodAt(strip()).foot).toBeCloseTo(foot, 0);
  expect(stoodAt(pane()!).foot).toBeLessThanOrEqual(stoodAt(strip()).top);
  standsClear(strip());
  standsClear(pane()!);
  strip().click();
  await settled(() => expect(pane()).toBeNull());
};
