import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PLAYLISTS, type PlaylistKey } from "../config/playlists";
import type { MusicStream, MusicStreamOptions } from "../types";

const streamMusic = vi.fn<(trackId: string, options: MusicStreamOptions) => MusicStream>(() => ({
  fadeOut: vi.fn(async () => {}),
  playedSeconds: () => 0,
}));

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

it("starts a track the browser refused on the page's next tap, and nothing before it", async () => {
  const { MusicRouter } = await fresh();
  const unmount = await mount(<MusicRouter playlist="app" />);
  await act(async () => streamMusic.mock.calls[0][1].onRefused());
  expect(streamedTracks()).toEqual([PLAYLISTS.app.tracks[0]]);
  await act(async () => window.dispatchEvent(new Event("pointerdown")));
  expect(streamedTracks()).toEqual([PLAYLISTS.app.tracks[0], PLAYLISTS.app.tracks[0]]);
  await unmount();
});

it("switches to another playlist at once, from its start", async () => {
  const { MusicRouter } = await fresh();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (playlist: PlaylistKey) => act(async () => root.render(<MusicRouter playlist={playlist} />));
  await render("app");
  await act(async () => streamMusic.mock.calls.at(-1)?.[1].onEnded());
  await render("eternum");
  await render("app");
  const [app, eternum, appAgain] = streamedTracks().slice(1);
  expect([app, new Set<string>(PLAYLISTS.eternum.tracks).has(eternum), appAgain]).toEqual([
    PLAYLISTS.app.tracks[1],
    true,
    PLAYLISTS.app.tracks[0],
  ]);
  await act(async () => root.unmount());
});

it("holds a game's music while its world loads, and starts it with the first view", async () => {
  const { MusicRouter, markWorldInteractive } = await fresh();
  const unmount = await mount(<MusicRouter playlist="app" waitsForWorld />);
  expect(streamMusic).not.toHaveBeenCalled();
  await act(async () => markWorldInteractive());
  expect(streamedTracks()).toHaveLength(1);
  expect(streamedTracks()).toEqual([PLAYLISTS.app.tracks[0]]);
  await unmount();
});
