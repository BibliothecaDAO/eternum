import { dayOf, readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAllAssets } from "@/audio/config/registry";
import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudio, FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";
import { markWorldInteractive } from "@/game-entry/world-interactive";
import { GameProvider } from "@/hooks/context/game-context";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { useDayEndStore } from "@/hooks/store/use-day-end-store";
import { spireScenario } from "@/lab/game/spire-scenario";
import { watchDayTurn } from "@/ui/features/world/components/expeditions/expedition-rollover";
import { FrontierMusic } from "./frontier-music";

const screens = useDayEndStore.getState;
const chain = useChainTimeStore.getState;
const starts: { id: string; time: number }[] = [];
const times = (id: string) => starts.filter((start) => start.id === id).map((start) => start.time);
const trackAt = new Map(getAllAssets().map((asset) => [asset.url, asset.id]));
const tracks = () => FakeAudio.created.map((song) => trackAt.get(song.src));
let root: Root;
let clock: FakeAudioContext;
let stopWatching: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  window.history.replaceState(null, "", "/map");
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  FakeAudio.reset();
  vi.stubGlobal("Audio", FakeAudio);
  clock = new FakeAudioContext();
  vi.stubGlobal(
    "AudioContext",
    vi.fn(() => clock),
  );
  vi.stubGlobal("fetch", async (url: string) => ({ arrayBuffer: async () => new TextEncoder().encode(url).buffer }));
  vi.spyOn(clock, "decodeAudioData").mockImplementation(
    async (bytes?: ArrayBuffer) =>
      ({ duration: new TextDecoder().decode(bytes).includes("day/ending") ? 29.1427 : 2 }) as AudioBuffer,
  );
  starts.length = 0;
  Object.assign(window, { __eternumAudioStarts: starts });
  markWorldInteractive();
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  stopWatching();
  act(() => root.unmount());
  screens().rest();
  screens().showSummary("none");
  setBlockTimestampSource(null);
  window.history.replaceState(null, "", "/");
  AudioManager.getInstance().dispose();
  Reflect.deleteProperty(window, "__eternumAudioStarts");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = async (turn: "opening" | "second" | "final", secondsBefore: number) => {
  const { store, player } = spireScenario();
  const rules = readExpeditionRules(store, 1)!;
  const first = dayOf(rules, rules.startMainAt)!;
  const day = turn === "opening" ? first : dayOf(rules, turn === "second" ? first.end : rules.endAt - 1)!;
  chain().anchor({ timestamp: (day.start - secondsBefore) * 1000 });
  const now = chain().getNowSeconds;
  setBlockTimestampSource(now);
  stopWatching = watchDayTurn({
    store,
    player,
    gameId: 1,
    chainNow: now,
    blockNow: now,
    isCalm: () => true,
    navigate: vi.fn(),
    reproject: vi.fn(),
  });
  await act(async () =>
    root.render(
      <GameProvider value={{ store } as GameClientSetup} account={{ address: player } as never}>
        <FrontierMusic />
      </GameProvider>,
    ),
  );
  return day;
};

const head = (second: number) => act(async () => chain().setHeartbeat({ timestamp: second * 1000 }));
const advance = (seconds: number) =>
  act(async () => {
    clock.advance(seconds);
    await vi.advanceTimersByTimeAsync(seconds * 1000);
  });

const dawn = async () => {
  expect(screens().phase).toBe("veil");
  const attempts = tracks();
  await advance(3);
  expect(screens().phase).toBe("nightfall");
  await advance(0.6);
  expect(screens().phase).toBe("black");
  expect(tracks()).toEqual(attempts);
  await advance(0.4);
  expect(screens().phase).toBe("dawn");
};

const expectClosing = async (end: number) => {
  await head(end - 3);
  expect(times("day.ending").at(-1)).toBe(clock.currentTime);
  await advance(3);
  expect(FakeAudio.last?.paused).toBe(true);
};

it("opens the season with a veil and keeps day one until its own close", async () => {
  const first = await open("opening", 1);
  await head(first.start);
  await advance(1);
  await dawn();
  expect(times("day.ended")).toEqual([]);
  expect(tracks().at(-1)).toBe("music.celestial_shores");
  await expectClosing(first.end);
  expect(times("day.ended")).toEqual([clock.currentTime]);
});

it.each(["second", "final"] as const)(
  "keeps the %s day's close when its head arrives after the five-second wait",
  async (turn) => {
    const phase = vi.spyOn(AudioManager.getInstance(), "setFrontierPhase");
    const day = await open(turn, 2);
    await advance(2);
    await advance(6);
    expect(tracks().at(-1)).toBe("music.celestial_shores");
    await head(day.start + 6);
    await advance(1);
    expect(phase).not.toHaveBeenCalledWith("seasonOver");
    expect(times("day.ended")).toEqual([2]);
    await dawn();
    await expectClosing(day.end);
    if (turn === "final") {
      await head(day.end);
      expect(times("season.ends")).toEqual([clock.currentTime]);
      expect(phase).toHaveBeenLastCalledWith("seasonOver");
      expect(times("day.ended")).toEqual([2]);
    } else expect(times("day.ended")).toEqual([2, clock.currentTime]);
  },
);

const returnBeforePoll = async (quiet: "muted" | "hidden") => {
  const change = (value: boolean) =>
    act(async () => {
      if (quiet === "muted") AudioManager.getInstance().setMuted(value);
      else {
        vi.spyOn(document, "hidden", "get").mockReturnValue(value);
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
  const day = await open("second", 41);
  await change(true);
  await head(day.start);
  await change(false);
  return day;
};

it.each(["muted", "hidden"] as const)("skips the missed ending when %s until just before the poll", async (quiet) => {
  const day = await returnBeforePoll(quiet);
  await advance(1);
  await dawn();
  expect(times("day.ended")).toEqual([]);
  await expectClosing(day.end);
  expect(times("day.ended")).toEqual([clock.currentTime]);
});

it.each(["delayed", "muted", "hidden"] as const)(
  "resumes Rain Pool at automatic dawn after a %s turn and one failed recording",
  async (turn) => {
    const day = turn === "delayed" ? await open("second", 2) : await returnBeforePoll(turn);
    if (turn === "delayed") {
      await advance(2);
      await advance(5);
    }
    expect(tracks().at(-1)).toBe("music.celestial_shores");
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await act(async () => FakeAudio.last!.listeners.get("error")!());
    expect(tracks().at(-1)).toBe("music.rain_pool");
    const interrupted = FakeAudio.last!;
    const attempts = tracks();
    await advance(0.5);
    interrupted.playTo(0.5);
    if (turn === "delayed") await head(day.start + 5);
    await advance(0.5);
    expect(interrupted.paused).toBe(true);
    await dawn();
    expect(times("day.ended")).toEqual(turn === "delayed" ? [2] : []);
    expect(tracks()).toEqual([...attempts, "music.rain_pool"]);
    const resumed = FakeAudio.last!;
    resumed.loadMetadata();
    expect(resumed.startedAt).toBe(0.5);
    expect(resumed.paused).toBe(false);
  },
);

it.each(["poll", "music"] as const)("cuts the ending short once when the %s sees the new head first", async (first) => {
  const day = await open("second", 3);
  if (first === "poll") {
    await act(async () => {
      clock.advance(1);
      chain().setHeartbeat({ timestamp: day.start * 1000 });
      vi.advanceTimersByTime(1000);
    });
  } else {
    await advance(0.5);
    await head(day.start);
    await advance(0.5);
  }
  const at = first === "poll" ? 1 : 0.5;
  expect(clock.sources[0].stopTime).toBeCloseTo(at + 0.04);
  expect(clock.sources[1].stopTime).toBe(at);
  expect(times("day.ended")).toEqual([3, at]);
  await dawn();
  await expectClosing(day.end);
});

it.each([1, 2])("uses Continue to retry at dawn after a refusal and recovers after %i refusal(s)", async (refusals) => {
  FakeAudio.starts = Array.from({ length: refusals }, () => async () => {
    throw new DOMException("Gesture needed", "NotAllowedError");
  });
  const day = await open("second", 10);
  const sunrise = "music.sunrise_ill_never_see";
  const morning = "music.celestial_shores";
  expect(tracks()).toEqual([sunrise]);
  screens().showSummary("shown");
  await head(day.start);
  await advance(1);
  await advance(3);
  expect(screens().phase).toBe("summary");
  const press = () =>
    act(async () => {
      window.dispatchEvent(new Event("pointerdown"));
    });
  await press();
  expect(tracks()).toEqual([sunrise]);
  await act(async () => screens().continueDay());
  await advance(0.6);
  expect(screens().phase).toBe("black");
  expect(tracks()).toEqual([sunrise]);
  await advance(0.4);
  expect(screens().phase).toBe("dawn");
  expect(tracks()).toEqual([sunrise, morning]);
  await press();
  expect(tracks()).toEqual(refusals === 2 ? [sunrise, morning, morning] : [sunrise, morning]);
  expect(FakeAudio.last?.paused).toBe(false);
});
