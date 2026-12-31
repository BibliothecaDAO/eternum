import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";
import { AudioCategory } from "@/audio/types";
import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { SettingsWindow } from "./settings-window";

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;

const open = async (inMatch: boolean) => {
  page = await openWindowInTestPage(
    <>
      {inMatch && <DrawnSheet />}
      <SettingsWindow match={inMatch ? { guide: "/", leave: () => {} } : undefined} onClose={() => {}} />
    </>,
  );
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
  vi.stubGlobal("AudioContext", FakeAudioContext);
  const audio = AudioManager.getInstance();
  vi.spyOn(audio, "play").mockResolvedValue(null);
  audio.setCategoryVolume(AudioCategory.MUSIC, 0.2);
});

afterEach(async () => {
  await page.close();
  AudioManager.getInstance().dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("moves each of the four match sliders independently", async () => {
  await open(true);
  const { master, music, effects, ambient } = words.settings;
  const ranges = [...page.dialog()!.querySelectorAll<HTMLInputElement>('input[type="range"]')];
  expect(ranges.map((range) => range.getAttribute("aria-label"))).toEqual([master, music, effects, ambient]);
  const audio = AudioManager.getInstance();
  const levels = (song: number, effect: number, background: number) => ({
    [AudioCategory.MUSIC]: song,
    [AudioCategory.UI]: effect,
    [AudioCategory.RESOURCE]: effect,
    [AudioCategory.BUILDING]: effect,
    [AudioCategory.COMBAT]: effect,
    [AudioCategory.AMBIENT]: background,
    [AudioCategory.ENVIRONMENT]: background,
  });
  await slideTo(master, "60");
  expect(audio.getState().categoryVolumes).toEqual(levels(0.2, 0.5, 0.5));
  await slideTo(music, "30");
  expect(audio.getState().categoryVolumes).toEqual(levels(0.3, 0.5, 0.5));
  await slideTo(effects, "40");
  expect(audio.getState().categoryVolumes).toEqual(levels(0.3, 0.4, 0.5));
  await slideTo(ambient, "70");
  expect(audio.getState().categoryVolumes).toEqual(levels(0.3, 0.4, 0.7));
  expect(audio.getState().masterVolume).toBe(0.6);
  expect(ranges.map((range) => range.value)).toEqual(["60", "30", "40", "70"]);
});

it("mutes, and says so", async () => {
  await open(true);
  await page.click(switchNamed(words.settings.mute)!);
  expect(AudioManager.getInstance().getState().muted).toBe(true);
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
