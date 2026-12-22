import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { markWorldInteractive } from "@/game-entry/world-interactive";
import { AppMusic, setAppMusic } from "@/shell/app-music";
import { PLAYLISTS } from "../config/playlists";
import { getAllAssets } from "../config/registry";
import { AudioManager } from "../core/AudioManager";
import { FakeAudio, FakeAudioContext } from "../core/media-doubles.test-fixture";
import { useAudio } from "../hooks/useAudio";
import { MusicRouter } from "./music-router";

const AUDIO_SETTINGS_KEY = "ETERNUM_AUDIO_SETTINGS";
const trackAtUrl = new Map(getAllAssets().map((asset) => [asset.url, asset.id]));
let root: Root;

function SettingsMute() {
  const { audioState, setMuted } = useAudio();
  return <button aria-pressed={audioState?.muted} onClick={() => setMuted(!audioState?.muted)} />;
}

beforeEach(() => {
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  FakeAudio.reset();
  localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({ muted: true, metAmbientSlider: true }));
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  await act(async () => root.unmount());
  AudioManager.getInstance().dispose();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.replaceChildren();
});

it.each(["blitz", "eternum", "app"] as const)(
  "unmuting in Settings leaves the %s playlist silent until it mounts again",
  async (playlist) => {
    markWorldInteractive();
    const waitsForWorld = playlist !== "app";
    await act(async () =>
      root.render(
        <>
          <MusicRouter playlist={playlist} waitsForWorld={waitsForWorld} />
          <SettingsMute />
        </>,
      ),
    );
    const mute = document.querySelector("button")!;
    expect(mute.getAttribute("aria-pressed")).toBe("true");
    expect(FakeAudio.plays).toHaveLength(0);
    await act(async () => mute.click());
    expect(JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY)!).muted).toBe(false);
    expect(FakeAudio.plays).toHaveLength(0);

    await act(async () => root.render(<MusicRouter key="rejoin" playlist={playlist} waitsForWorld={waitsForWorld} />));
    expect(FakeAudio.plays).toHaveLength(1);
    expect(PLAYLISTS[playlist].tracks).toContain(trackAtUrl.get(FakeAudio.created[0].src));
  },
);

it("the app's own switch lifts a match mute and starts its first track once", async () => {
  await act(async () => root.render(<AppMusic />));
  await act(async () => window.dispatchEvent(new Event("pointerdown")));
  expect(FakeAudio.plays).toHaveLength(0);
  await act(async () => setAppMusic(true));
  await act(async () => vi.dynamicImportSettled());
  expect(JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY)!).muted).toBe(false);
  expect(FakeAudio.plays).toHaveLength(1);
  expect(trackAtUrl.get(FakeAudio.created[0].src)).toBe(PLAYLISTS.app.tracks[0]);
});
