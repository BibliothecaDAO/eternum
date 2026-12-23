import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AudioCategory, type AudioState } from "@/audio/types";

const audio = vi.hoisted(() => ({ state: null as unknown as AudioState }));
vi.mock("@/audio/core/AudioManager", async (importOriginal) => {
  const manager = {
    play: async () => null,
    isInitialized: () => true,
    initialize: async () => {},
    registerAsset: () => {},
    getState: () => structuredClone(audio.state),
    setMuted: (muted: boolean) => void (audio.state.muted = muted),
    setMasterVolume: (volume: number) => void (audio.state.masterVolume = volume),
    setCategoryVolume: (category: AudioCategory, volume: number) =>
      void (audio.state.categoryVolumes[category] = volume),
  };
  return {
    ...(await importOriginal<typeof import("@/audio/core/AudioManager")>()),
    AudioManager: { getInstance: () => manager },
  };
});

import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { SoundWindow } from "./sound-window";

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;

const open = async (inMatch: boolean) => {
  page = await openWindowInTestPage(<SoundWindow inMatch={inMatch} onClose={() => {}} />);
};
const slider = (label: string) =>
  page.dialog()!.querySelector<HTMLInputElement>(`input[type="range"][aria-label="${label}"]`)!;
const slideTo = (label: string, value: string) =>
  act(async () => {
    slider(label).value = value;
    slider(label).dispatchEvent(new Event("input", { bubbles: true }));
  });
const switchNamed = (label: string) =>
  page.dialog()!.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`);

beforeEach(() => {
  audio.state = {
    masterVolume: 1,
    categoryVolumes: Object.fromEntries(
      Object.values(AudioCategory).map((category) => [category, 0.2]),
    ) as AudioState["categoryVolumes"],
    muted: false,
    spatialEnabled: true,
    qualityTier: "high",
  };
});

afterEach(async () => {
  await page.close();
  localStorage.clear();
});

it("moves each volume alone, Effects moving every sound but the music", async () => {
  await open(true);
  await slideTo(words.settings.master, "60");
  await slideTo(words.settings.effects, "40");
  const { [AudioCategory.MUSIC]: music, ...effects } = audio.state.categoryVolumes;
  expect(audio.state.masterVolume).toBe(0.6);
  expect(music).toBe(0.2);
  expect(new Set(Object.values(effects))).toEqual(new Set([0.4]));
  expect(slider(words.settings.effects).value).toBe("40");
});

it("gives every volume the window's width to slide over", async () => {
  await open(true);
  const widths = [words.settings.master, words.settings.music, words.settings.effects].map((label) =>
    Number.parseFloat(slider(label).style.width),
  );
  const windowWidth = Number.parseFloat(page.dialog()!.style.width);
  for (const width of widths) expect(width / windowWidth).toBeGreaterThan(0.85);
});

it("mutes, and says so", async () => {
  await open(true);
  await page.click(switchNamed(words.settings.mute)!);
  expect(audio.state.muted).toBe(true);
  expect(switchNamed(words.settings.mute)!.getAttribute("aria-checked")).toBe("true");
});

it("turns the music on or off at home alone, its volume waiting while it is off", async () => {
  await open(false);
  expect(slider(words.settings.music).disabled).toBe(true);
  await page.click(switchNamed(words.settings.music)!);
  expect(slider(words.settings.music).disabled).toBe(false);
  await page.close();
  await open(true);
  expect(switchNamed(words.settings.music)).toBeNull();
});
