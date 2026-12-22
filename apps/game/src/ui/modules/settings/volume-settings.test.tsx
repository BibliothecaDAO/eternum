import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";
import { AudioCategory } from "@/audio/types";
import { stateSettles } from "@/testing/settles";
import { words } from "@/ui/design-system/kit/words";
import { VolumeSliders } from "./volume-settings";

let host: HTMLDivElement;
let root: Root;

const sliders = () => [...host.querySelectorAll<HTMLInputElement>('input[type="range"]')];
const slider = (label: string) => sliders().find((input) => input.getAttribute("aria-label") === label)!;
const drag = (label: string, to: number) =>
  act(() => {
    const input = slider(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(to));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const levels = () => AudioManager.getInstance().getState().categoryVolumes;

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal("AudioContext", FakeAudioContext);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<VolumeSliders />));
  await stateSettles(() => expect(sliders().map((input) => input.value)).toEqual(["100", "8", "20", "15"]));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  AudioManager.getInstance().dispose();
  vi.unstubAllGlobals();
});

describe("the volume sliders", () => {
  it("are four, Ambient after Effects, each at its factory level", () => {
    expect(sliders().map((input) => input.getAttribute("aria-label"))).toEqual([
      words.settings.master,
      words.settings.music,
      words.settings.effects,
      words.settings.ambient,
    ]);
  });

  it("Ambient sets the ambience and the weather, and nothing else", async () => {
    await drag(words.settings.ambient, 40);
    expect(levels()).toEqual({
      [AudioCategory.MUSIC]: 0.08,
      [AudioCategory.UI]: 0.2,
      [AudioCategory.RESOURCE]: 0.25,
      [AudioCategory.BUILDING]: 0.2,
      [AudioCategory.COMBAT]: 0.1,
      [AudioCategory.AMBIENT]: 0.4,
      [AudioCategory.ENVIRONMENT]: 0.4,
    });
    expect(slider(words.settings.ambient).value).toBe("40");
  });

  it("Effects sets every other sound but the music, and no longer the ambience or the weather", async () => {
    await drag(words.settings.effects, 30);
    expect(levels()).toEqual({
      [AudioCategory.MUSIC]: 0.08,
      [AudioCategory.UI]: 0.3,
      [AudioCategory.RESOURCE]: 0.3,
      [AudioCategory.BUILDING]: 0.3,
      [AudioCategory.COMBAT]: 0.3,
      [AudioCategory.AMBIENT]: 0.15,
      [AudioCategory.ENVIRONMENT]: 0.2,
    });
  });

  it("Music sets the music alone, and Master the master", async () => {
    await drag(words.settings.music, 50);
    expect(levels()[AudioCategory.MUSIC]).toBe(0.5);
    expect(levels()[AudioCategory.AMBIENT]).toBe(0.15);
    await drag(words.settings.master, 70);
    expect(AudioManager.getInstance().getState().masterVolume).toBe(0.7);
  });
});
