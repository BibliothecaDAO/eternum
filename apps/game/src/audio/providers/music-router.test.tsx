import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PLAYLISTS } from "../config/playlists";
import type { MusicStreamOptions } from "../types";

const streamMusic = vi.fn((_trackId: string, _options: MusicStreamOptions) => ({ fadeOut: vi.fn(async () => {}) }));

vi.mock("../hooks/useAudio", () => ({
  useAudio: () => ({ isReady: true, audioState: { muted: false }, streamMusic }),
}));

const fresh = async () => {
  vi.resetModules();
  const { MusicRouter } = await import("./music-router");
  const { markWorldInteractive } = await import("@/game-entry/world-interactive");
  return { MusicRouter, markWorldInteractive };
};

const mount = async (node: React.ReactNode) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return () => act(async () => root.unmount());
};

const streamedTracks = () => streamMusic.mock.calls.map(([trackId]) => trackId);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  streamMusic.mockClear();
});

afterEach(() => document.body.replaceChildren());

it("streams the app's first track as soon as the player turns music on, before any world has loaded", async () => {
  const { MusicRouter } = await fresh();
  const unmount = await mount(<MusicRouter playlist="app" />);
  expect(streamedTracks()).toEqual([PLAYLISTS.app.tracks[0]]);
  await unmount();
});

it("keeps playing after React mounts it twice, as StrictMode does in development", async () => {
  const { MusicRouter } = await fresh();
  const unmount = await mount(
    <StrictMode>
      <MusicRouter playlist="app" />
    </StrictMode>,
  );
  const playing = streamMusic.mock.results.at(-1)?.value;
  expect(streamedTracks().at(-1)).toBe(PLAYLISTS.app.tracks[0]);
  expect(playing.fadeOut).not.toHaveBeenCalled();
  await unmount();
});

it("streams the next track when one ends", async () => {
  const { MusicRouter } = await fresh();
  const unmount = await mount(<MusicRouter playlist="app" />);
  await act(async () => streamMusic.mock.calls[0][1].onEnded());
  expect(streamedTracks()).toEqual(PLAYLISTS.app.tracks.slice(0, 2));
  await unmount();
});

it("moves on when a track fails, stops once every track has failed, and tries again when the page is back", async () => {
  const { MusicRouter } = await fresh();
  const unmount = await mount(<MusicRouter playlist="app" />);
  for (let failed = 0; failed < PLAYLISTS.app.tracks.length; failed += 1) {
    await act(async () => streamMusic.mock.calls.at(-1)?.[1].onFailed());
  }
  expect(streamedTracks()).toEqual([...PLAYLISTS.app.tracks]);
  await act(async () => window.dispatchEvent(new Event("online")));
  expect(streamedTracks()).toEqual([...PLAYLISTS.app.tracks, PLAYLISTS.app.tracks[0]]);
  await unmount();
});

it("holds a game's music while its world loads, and starts it with the first view", async () => {
  const { MusicRouter, markWorldInteractive } = await fresh();
  const unmount = await mount(<MusicRouter playlist="frontier" waitsForWorld />);
  expect(streamMusic).not.toHaveBeenCalled();
  await act(async () => markWorldInteractive());
  expect(streamedTracks()).toHaveLength(1);
  expect(PLAYLISTS.frontier.tracks).toContain(streamedTracks()[0]);
  await unmount();
});
