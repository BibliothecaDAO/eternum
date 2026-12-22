import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAllAssets } from "@/audio/config/registry";
import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudio, FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";
import { markWorldInteractive } from "@/game-entry/world-interactive";
import { AREA_MOMENTS } from "./frontier-moment.test-fixture";
import { FrontierPoolMusic } from "./frontier-pool-music";

// A file of its own: the world becomes interactive once for the page, and this page starts before it has.

const TRACK_AT_URL = new Map(getAllAssets().map((asset) => [asset.url, asset.id]));
const tracksStarted = () => FakeAudio.created.map((element) => TRACK_AT_URL.get(element.src) ?? element.src);

beforeEach(() => {
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  FakeAudio.reset();
});

afterEach(() => {
  AudioManager.getInstance().dispose();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("holds Frontier's music while its world loads, and starts it from where the player is at the first view", async () => {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<FrontierPoolMusic moment={AREA_MOMENTS.surface} />));
  await act(async () => root.render(<FrontierPoolMusic moment={AREA_MOMENTS.deep} />));
  expect(tracksStarted()).toEqual([]);
  await act(async () => markWorldInteractive());
  expect(tracksStarted()).toEqual(["music.order_of_rage"]);
  await act(async () => root.unmount());
});
