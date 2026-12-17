import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAllAssets } from "@/audio/config/registry";
import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudio, FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";
import { useAudio } from "@/audio/hooks/useAudio";
import { markWorldInteractive } from "@/game-entry/world-interactive";
import { type DayEndPhase, useDayEndStore } from "@/hooks/store/use-day-end-store";
import { nonEmpty } from "@/testing/non-empty";
import { seededRandom } from "@/three/utils/seeded-random";
import type { DayHour } from "../hud/day-clock";
import { FrontierDayEndSound } from "./frontier-day-end-sound";
import { AREA_MOMENTS } from "./frontier-moment.test-fixture";
import type { FrontierMoment } from "./frontier-pool";
import { FrontierPoolMusic } from "./frontier-pool-music";

/*
 * Frontier's music held to its rule. Every expected track comes from the rule's table and the soundtrack's
 * order, written out below; nothing here asks the game which pool plays where.
 */

/** The soundtrack's order: each pool's tracks as they play, starting over after the last. */
const ORDER = {
  realmSurface: [
    "music.happy_realm",
    "music.shining_realms",
    "music.wanderers_chronicle",
    "music.twilight_harvest",
    "music.shadow_song",
    "music.strangers_arrival",
    "music.beyond_horizon",
    "music.furrow",
    "music.millstone",
    "music.banked_fire",
    "music.long_shadows",
    "music.daybreak",
  ],
  veilHollow: [
    "music.birds_paradise",
    "music.frostfall",
    "music.undertow",
    "music.the_winding_stair",
    /** Heavy Feeling. */
    "music.monophonic_mixtape_13",
    "music.cha_cha_chi",
    "music.bumu_bun",
  ],
  deep: [
    "music.order_of_rage",
    "music.cold_ledger",
    "music.stalemate",
    "music.watchfires",
    "music.the_engine_below",
    /** Deep Calling. */
    "music.monophonic_mixtape_10",
  ],
  firstHour: [
    "music.celestial_shores",
    "music.rain_pool",
    "music.ash_light",
    "music.empty_fields",
    "music.dew_on_the_wall",
  ],
  lastHour: [
    "music.sunrise_ill_never_see",
    "music.light_through_darkness",
    "music.order_of_anger",
    "music.sand_runs",
    "music.last_light",
  ],
  /** The Deep's last hour: the last hour's rotation, keeping its place, then the Deep's own last-hour tracks. */
  lastHourDeep: [
    "music.sunrise_ill_never_see",
    "music.light_through_darkness",
    "music.order_of_anger",
    "music.sand_runs",
    "music.last_light",
    "music.no_time",
    "music.signal",
  ],
} as const;
type Pool = keyof typeof ORDER;
type Area = keyof typeof AREA_MOMENTS;
type Hour = "first" | "neither" | "last";

/** The rule's table: the pool for an area and an hour. */
const TABLE: Record<Area, Record<Hour, Pool>> = {
  realm: { first: "firstHour", neither: "realmSurface", last: "lastHour" },
  surface: { first: "firstHour", neither: "realmSurface", last: "lastHour" },
  veil: { first: "firstHour", neither: "veilHollow", last: "lastHour" },
  hollow: { first: "firstHour", neither: "veilHollow", last: "lastHour" },
  deep: { first: "deep", neither: "deep", last: "lastHourDeep" },
};
/** The hour pools and the areas each plays in. */
const HOUR_POOL_AREAS: Partial<Record<Pool, readonly Area[]>> = {
  firstHour: ["realm", "surface", "veil", "hollow"],
  lastHour: ["realm", "surface", "veil", "hollow", "deep"],
  lastHourDeep: ["deep"],
};
const AREAS: readonly Area[] = ["realm", "surface", "veil", "hollow", "deep"];
/** The Deep's own last-hour tracks: they start only in the Deep's last hour, outside a day's turn or a later summary. */
const DEEP_LAST_HOUR_TRACKS: readonly string[] = ["music.no_time", "music.signal"];
const SUNRISE = "music.sunrise_ill_never_see";
const OUT_OF_PLACE_MS = 8_000;
const SCREENS: readonly DayEndPhase[] = ["veil", "summary", "nightfall", "black"];

const rotationOf = (pool: Pool): Pool => (pool === "lastHourDeep" ? "lastHour" : pool);
const poolOfTrack = (track: string): Pool =>
  (["realmSurface", "veilHollow", "deep", "firstHour", "lastHour"] as const).find((pool) =>
    (ORDER[pool] as readonly string[]).includes(track),
  ) ?? "lastHourDeep";
const areaOf = ({ onMap, layer }: FrontierMoment): Area =>
  !onMap ? "realm" : (["surface", "veil", "hollow", "deep"] as const)[layer ?? 1];
const poolHere = (moment: FrontierMoment): Pool => TABLE[areaOf(moment)][moment.hour ?? "neither"];
const silent = (moment: FrontierMoment) => moment.sound !== "day";

interface Start {
  track: string;
  seconds: number;
  at: number;
}

/** The rule, kept beside the game: what must start, from where, and when. */
class TheRule {
  readonly starts: Start[] = [];
  private song: { track: string; day: number | undefined; seconds: number } | null = null;
  private readonly places = new Map<Pool, { track: string; seconds: number; finished: boolean; day?: number }>();
  private outOfPlaceSince: number | undefined;
  private canPlay = false;

  constructor(
    private moment: FrontierMoment,
    public now: number,
  ) {}

  playing() {
    return this.song;
  }

  moved(next: FrontierMoment) {
    const before = this.moment;
    this.moment = next;
    if (before.day !== undefined && next.day !== undefined && before.day !== next.day) {
      this.places.clear();
      this.song = null;
      this.outOfPlaceSince = undefined;
    }
    this.place(before);
  }

  becomesPlayable() {
    this.canPlay = true;
    this.place(this.moment);
  }

  listenedTo(seconds: number) {
    if (this.song) this.song.seconds = seconds;
  }

  /** A natural crossfade advances the rotation once, the next track coming from where a track starts now. */
  songEnds() {
    if (!this.song) return;
    this.keepPlace(true);
    this.start();
  }

  nextDeadline() {
    return this.outOfPlaceSince === undefined ? undefined : this.outOfPlaceSince + OUT_OF_PLACE_MS;
  }

  deadlinePasses() {
    this.now = this.nextDeadline() ?? this.now;
    this.place(this.moment);
  }

  private source() {
    const pool = poolHere(this.moment);
    return { pool, day: HOUR_POOL_AREAS[pool] ? this.moment.day : undefined };
  }

  private start() {
    const { pool, day } = this.source();
    const tracks: readonly string[] = ORDER[pool];
    const place = this.places.get(rotationOf(pool));
    const at = place && place.day === day ? tracks.indexOf(place.track) : -1;
    const index = !place || at < 0 ? 0 : place.finished ? (at + 1) % tracks.length : at;
    const seconds = !place || at < 0 || place.finished ? 0 : place.seconds;
    this.song = { track: tracks[index], day, seconds };
    this.starts.push({ track: tracks[index], seconds, at: this.now });
    this.outOfPlaceSince = undefined;
  }

  private keepPlace(finished: boolean) {
    if (!this.song) return;
    const { track, seconds, day } = this.song;
    this.places.set(rotationOf(poolOfTrack(track)), { track, seconds: finished ? 0 : seconds, finished, day });
  }

  /** A song keeps playing while it belongs to the table's pool here, and its hour pool's day. */
  private belongs() {
    const song = this.song!;
    const here = poolHere(this.moment);
    const songPool = poolOfTrack(song.track);
    const inPool = songPool === here || (here === "lastHourDeep" && songPool === "lastHour");
    return inPool && (!HOUR_POOL_AREAS[songPool] || song.day === this.moment.day);
  }

  /** The immediate switches. */
  private stopsAtOnce(before: FrontierMoment) {
    const songPool = poolOfTrack(this.song!.track);
    const viewChanged = before.onMap !== this.moment.onMap && poolHere(before) !== poolHere(this.moment);
    const areas = HOUR_POOL_AREAS[songPool];
    const leftAreas = areas !== undefined && !areas.includes(areaOf(this.moment));
    return viewChanged || leftAreas;
  }

  /** Start a song if none plays; keep, wait on, or switch one that plays. */
  private place(before: FrontierMoment) {
    if (silent(this.moment)) {
      this.keepPlace(false);
      this.song = null;
      this.outOfPlaceSince = undefined;
      return;
    }
    if (!this.song) {
      if (this.canPlay) this.start();
      return;
    }
    if (this.belongs()) {
      this.outOfPlaceSince = undefined;
      return;
    }
    const since = this.outOfPlaceSince ?? this.now;
    if (this.stopsAtOnce(before) || this.now >= since + OUT_OF_PLACE_MS) {
      this.keepPlace(false);
      this.start();
      return;
    }
    this.outOfPlaceSince = since;
  }
}

const TRACK_AT_URL = new Map(getAllAssets().map((asset) => [asset.url, asset.id]));

/** A media element that notes when it was made: when its track started. */
class TimedAudio extends FakeAudio {
  readonly createdAt = Date.now();
}

/** Each track the game started: which, from what second once its file's header has arrived, and when. */
const startsSoFar = (): (Omit<Start, "seconds"> & { seconds: number | "loading" })[] =>
  FakeAudio.created.map((element) => ({
    track: TRACK_AT_URL.get(element.src) ?? element.src,
    seconds: element.startedAt ?? "loading",
    at: (element as TimedAudio).createdAt,
  }));

/** Each track the game started, every file's header taken as arrived. */
const gameStarts = (): Start[] => {
  FakeAudio.created.forEach((element) => element.loadMetadata());
  return startsSoFar().map((start) => ({ ...start, seconds: start.seconds === "loading" ? 0 : start.seconds }));
};

const differs = (game: ReturnType<typeof startsSoFar>[number] | undefined, rule: Start | undefined) =>
  game?.track !== rule?.track ||
  game?.at !== rule?.at ||
  (game?.seconds !== "loading" && game?.seconds !== rule?.seconds);

const AUDIO_SETTINGS_KEY = "ETERNUM_AUDIO_SETTINGS";

/** What a test mounted, let go after it even when it fails, so the next test starts on a page with no music. */
const mounted: Root[] = [];
const leaveThePage = async () => {
  await act(async () => mounted.splice(0).forEach((root) => root.unmount()));
  AudioManager.getInstance().dispose();
};

/**
 * Frontier's music in the game, on the real AudioManager, with the rule kept beside it. The world is up (it stays up for
 * the page, so this file's tests share it); the player joins with music off, and playback can begin once Settings turns
 * it on. Its own file holds the music waiting for the world.
 */
const playFrontier = async (first: FrontierMoment) => {
  localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({ muted: true, metAmbientSlider: true }));
  markWorldInteractive();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  mounted.push(root);
  const rule = new TheRule(first, Date.now());
  await act(async () => root.render(<FrontierPoolMusic moment={first} />));
  /** Settings, mounted beside the music as the game mounts it, with its own hold on the audio. */
  let settings: ReturnType<typeof useAudio> | undefined;
  const Settings = () => {
    settings = useAudio();
    return null;
  };
  const settingsRoot = createRoot(document.body.appendChild(document.createElement("div")));
  mounted.push(settingsRoot);
  await act(async () => settingsRoot.render(<Settings />));
  const advance = async (ms: number) => {
    await act(async () => vi.advanceTimersByTime(ms));
    rule.now += ms;
  };
  return {
    rule,
    at: async (moment: FrontierMoment) => {
      await act(async () => root.render(<FrontierPoolMusic moment={moment} />));
      rule.moved(moment);
    },
    becomesPlayable: async () => {
      await act(async () => settings?.setMuted(false));
      rule.becomesPlayable();
    },
    /** Time passes: the game's deadlines fire as they come, and the rule's with them. */
    wait: async (ms: number) => {
      const end = rule.now + ms;
      for (let due = rule.nextDeadline(); due !== undefined && due <= end; due = rule.nextDeadline()) {
        await advance(due - rule.now);
        rule.deadlinePasses();
      }
      await advance(end - rule.now);
    },
    listenTo: async (seconds: number) => {
      await act(async () => FakeAudio.created.at(-1)?.playTo(seconds));
      rule.listenedTo(seconds);
    },
    songEnds: async () => {
      await act(async () => FakeAudio.created.at(-1)?.playToEnd());
      rule.songEnds();
    },
    /** The player moves in the same update as the song playing reaches its crossfade. */
    movesAsSongEnds: async (moment: FrontierMoment) => {
      await act(async () => {
        root.render(<FrontierPoolMusic moment={moment} />);
        FakeAudio.created.at(-1)?.playToEnd();
      });
      rule.moved(moment);
      rule.songEnds();
    },
    /** The song playing's file fails. */
    songFails: async () => {
      await act(async () => FakeAudio.created.at(-1)?.listeners.get("error")?.());
    },
    /** The player taps the page. */
    tapsThePage: async () => {
      await act(async () => window.dispatchEvent(new Event("pointerdown")));
      await act(async () => Promise.allSettled(FakeAudio.plays));
    },
    leave: leaveThePage,
  };
};

const momentAt = (area: Area, more: Partial<FrontierMoment> = {}): FrontierMoment => ({
  ...AREA_MOMENTS[area],
  sound:
    more.phase === "summary" || more.phase === "veil"
      ? "dayEnd"
      : more.phase === "nightfall" || more.phase === "black"
        ? "dark"
        : "day",
  ...more,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Audio", TimedAudio);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  FakeAudio.reset();
});

afterEach(async () => {
  await leaveThePage();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.replaceChildren();
});

describe("Frontier's music against its rule", () => {
  it.each([
    { dawn: 3, track: ORDER.deep[1], seconds: 12 },
    { dawn: 4, track: ORDER.deep[0], seconds: 0 },
  ])(
    "releases the stream for a later recap and resumes at $seconds seconds on day $dawn",
    async ({ dawn, track, seconds }) => {
      markWorldInteractive();
      const root = createRoot(document.createElement("div"));
      mounted.push(root);
      const screens = useDayEndStore.getState;
      let day = 3;
      const render = (sound: FrontierMoment["sound"]) =>
        root.render(<FrontierPoolMusic moment={momentAt("deep", { day, phase: screens().phase, sound })} />);
      const leave = AudioManager.getInstance().mountFrontier();
      const stop = new FrontierDayEndSound(render).listen();
      try {
        await act(async () => render("day"));
        await act(async () => FakeAudio.last!.playToEnd());
        const interrupted = FakeAudio.last!;
        interrupted.playTo(12);
        await act(async () => {
          screens().showSummary("shown");
          screens().begin("later");
        });
        expect(interrupted.paused).toBe(true);
        expect(interrupted.currentTime).toBe(0);
        day = dawn;
        await act(async () => screens().continueDay());
        await act(async () => vi.advanceTimersByTime(600));
        expect(screens().phase).toBe("black");
        expect(FakeAudio.plays).toHaveLength(2);
        await act(async () => {
          screens().markLandReady();
          vi.advanceTimersByTime(400);
        });
        expect(screens().phase).toBe("dawn");
        expect(gameStarts().map(({ track, seconds }) => [track, seconds])).toEqual([
          [ORDER.deep[0], 0],
          [ORDER.deep[1], 0],
          [track, seconds],
        ]);
        expect(interrupted.paused).toBe(true);
      } finally {
        stop();
        leave();
        screens().rest();
        screens().showSummary("none");
      }
    },
  );

  it.each([7999, 8000])("first plays today's pool for a viewer %i ms after a day change", async (ms) => {
    const frontier = await playFrontier(momentAt("surface", { hour: "last" }));
    await frontier.at(momentAt("realm", { day: 4, hour: "first" }));
    await frontier.wait(ms);
    await frontier.becomesPlayable();
    expect(tracksStarted()).toEqual([ORDER.firstHour[0]]);
    await frontier.leave();
  });

  it("fades the stream for exactly the last three seconds, with no restart until dawn", async () => {
    const frontier = await playFrontier(momentAt("deep", { hour: "last" }));
    await frontier.becomesPlayable();
    await frontier.at(momentAt("deep", { hour: "last", sound: "closing" }));
    await frontier.wait(2999);
    expect(FakeAudio.last?.paused).toBe(false);
    await frontier.wait(1);
    expect(FakeAudio.last?.paused).toBe(true);
    await frontier.at(momentAt("surface", { day: 4, hour: "first", sound: "dayEnd" }));
    expect(tracksStarted()).toEqual([SUNRISE]);
    await frontier.at(momentAt("surface", { day: 4, hour: "first", phase: "dawn" }));
    expect(tracksStarted()).toEqual([SUNRISE, ORDER.firstHour[0]]);
    await frontier.leave();
  });

  it("waits through a late live veil and starts a short day's last hour at dawn", async () => {
    const frontier = await playFrontier(momentAt("surface", { hour: "last" }));
    await frontier.at(momentAt("realm", { day: 4, hour: "last" }));
    await frontier.wait(9000);
    await frontier.at(momentAt("realm", { day: 4, hour: "last", phase: "veil" }));
    await frontier.at(momentAt("realm", { day: 4, hour: "last", phase: "summary" }));
    await frontier.becomesPlayable();
    expect(tracksStarted()).toEqual([]);
    await frontier.at(momentAt("realm", { day: 4, hour: "last", phase: "dawn" }));
    expect(tracksStarted()).toEqual([SUNRISE]);
    await frontier.leave();
  });

  it("stays silent under a later recap through a day change and resets every rotation", async () => {
    const frontier = await playFrontier(momentAt("deep"));
    await frontier.becomesPlayable();
    await frontier.songEnds();
    await frontier.at(momentAt("deep", { phase: "summary" }));
    await frontier.at(momentAt("deep", { day: 4, phase: "summary" }));
    await frontier.wait(3000);
    expect(FakeAudio.last?.paused).toBe(true);
    await frontier.songEnds();
    expect(tracksStarted()).toEqual([ORDER.deep[0], ORDER.deep[1]]);
    await frontier.at(momentAt("deep", { day: 4, phase: "dawn" }));
    expect(tracksStarted()).toEqual([ORDER.deep[0], ORDER.deep[1], ORDER.deep[0]]);
    await frontier.leave();
  });

  it("keeps the 8 s from the Deep across the Surface and the Realm board, one pool, and switches at 8 s", async () => {
    const frontier = await playFrontier(momentAt("deep"));
    await frontier.becomesPlayable();
    await frontier.at(momentAt("surface"));
    await frontier.wait(6_000);
    await frontier.at(momentAt("realm"));
    await frontier.wait(1_999);
    expect(gameStarts().map(({ track }) => track)).toEqual([ORDER.deep[0]]);
    await frontier.wait(1);
    const first = frontier.rule.starts[0].at;
    expect(gameStarts().map(({ track, at }) => `${track} +${at - first}`)).toEqual([
      `${ORDER.deep[0]} +0`,
      `${ORDER.realmSurface[0]} +8000`,
    ]);
    expect(gameStarts()).toEqual(frontier.rule.starts);
    await frontier.leave();
  });

  it("holds first playback until dawn during a live day's end", async () => {
    const frontier = await playFrontier(momentAt("hollow", { hour: "last" }));
    await frontier.at(momentAt("hollow", { hour: "last", phase: "veil" }));
    await frontier.at(momentAt("hollow", { day: 4, hour: "first", phase: "summary" }));
    await frontier.becomesPlayable();
    await frontier.at(momentAt("hollow", { day: 4, hour: "first", phase: "dawn" }));
    expect(gameStarts().map(({ track }) => track)).toEqual(["music.celestial_shores"]);
    expect(gameStarts()).toEqual(frontier.rule.starts);
    await frontier.leave();
  });

  it.each(DEEP_LAST_HOUR_TRACKS.map((track, index) => [track, index] as const))(
    "stops %s, one of the Deep's own last-hour tracks, at once when the season ends in the Deep",
    async (deepTrack, index) => {
      const frontier = await playFrontier(momentAt("deep", { hour: "last" }));
      await frontier.becomesPlayable();
      for (let track = 1; track <= ORDER.lastHour.length + index; track += 1) await frontier.songEnds();
      await frontier.at(momentAt("deep", { day: undefined, hour: null, sound: "seasonOver" }));
      await frontier.wait(3000);
      expect(tracksStarted().at(-1)).toBe(deepTrack);
      expect(FakeAudio.last?.paused).toBe(true);
      expect(gameStarts()).toEqual(frontier.rule.starts);
      await frontier.leave();
    },
  );

  it("starts no song during a summary opened later", async () => {
    const frontier = await playFrontier(momentAt("deep", { hour: "last" }));
    await frontier.becomesPlayable();
    for (let track = 1; track < ORDER.lastHour.length; track += 1) await frontier.songEnds();
    await frontier.at(momentAt("deep", { hour: "last", phase: "summary" }));
    await frontier.songEnds();
    expect(gameStarts().map(({ track }) => track)).toEqual([...ORDER.lastHour]);
    expect(gameStarts()).toEqual(frontier.rule.starts);
    await frontier.leave();
  });
});

const refuseAutoplay = async () => {
  throw new DOMException("play() needs a user gesture", "NotAllowedError");
};

const tracksStarted = () => FakeAudio.created.map((element) => TRACK_AT_URL.get(element.src) ?? element.src);

describe("Frontier's music, as Settings, the page and the browser allow it", () => {
  it("starts from where the player is when Settings turns on music that was off when they joined", async () => {
    const frontier = await playFrontier(momentAt("surface"));
    await frontier.at(momentAt("deep"));
    expect(tracksStarted()).toEqual([]);
    expect(FakeAudio.plays).toHaveLength(0);
    await frontier.becomesPlayable();
    expect(tracksStarted()).toEqual([ORDER.deep[0]]);
    expect(FakeAudio.plays).toHaveLength(1);
    await frontier.leave();
  });

  it("follows a song that ends as the player moves from where the player now is", async () => {
    const frontier = await playFrontier(momentAt("deep"));
    await frontier.becomesPlayable();
    await frontier.movesAsSongEnds(momentAt("hollow"));
    expect(tracksStarted()).toEqual([ORDER.deep[0], ORDER.veilHollow[0]]);
    expect(gameStarts()).toEqual(frontier.rule.starts);
    await frontier.leave();
  });

  it("starts from where the player is, not where the browser refused to play, when the page is first tapped", async () => {
    FakeAudio.starts = [refuseAutoplay];
    const frontier = await playFrontier(momentAt("deep"));
    await frontier.becomesPlayable();
    await act(async () => Promise.allSettled(FakeAudio.plays));
    await frontier.at(momentAt("hollow"));
    await frontier.tapsThePage();
    expect(tracksStarted()).toEqual([ORDER.deep[0], ORDER.veilHollow[0]]);
    expect(FakeAudio.plays).toHaveLength(2);
    await frontier.at(momentAt("deep"));
    await frontier.wait(OUT_OF_PLACE_MS);
    expect(tracksStarted().at(-1)).toBe(ORDER.deep[0]);
    await frontier.leave();
  });

  it("counts the failure before automatic dawn when every remaining recording fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const frontier = await playFrontier(momentAt("surface", { hour: "first" }));
    await frontier.becomesPlayable();
    await frontier.songFails();
    await frontier.at(momentAt("surface", { hour: "first", phase: "veil" }));
    await frontier.at(momentAt("surface", { hour: "first", phase: "dawn" }));
    for (const track of nonEmpty(ORDER.firstHour.slice(1))) {
      expect(tracksStarted().at(-1)).toBe(track);
      await frontier.songFails();
    }
    const attempted = [ORDER.firstHour[0], ORDER.firstHour[1], ...ORDER.firstHour.slice(1)];
    await frontier.wait(OUT_OF_PLACE_MS);
    expect(tracksStarted()).toEqual(attempted);
    expect(FakeAudio.last?.paused).toBe(true);
    await frontier.tapsThePage();
    expect(tracksStarted()).toEqual([...attempted, ORDER.firstHour[0]]);
    await frontier.leave();
  });

  it("holds an exhausted rotation through automatic dawn until a different rotation starts", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const frontier = await playFrontier(momentAt("surface", { hour: "first" }));
    await frontier.becomesPlayable();
    for (const track of nonEmpty(ORDER.firstHour)) {
      expect(tracksStarted().at(-1)).toBe(track);
      await frontier.songFails();
    }
    await frontier.at(momentAt("surface", { hour: "first", phase: "veil" }));
    await frontier.at(momentAt("surface", { hour: "first", phase: "dawn" }));
    await frontier.wait(OUT_OF_PLACE_MS);
    expect(tracksStarted()).toEqual(ORDER.firstHour);
    expect(FakeAudio.last?.paused).toBe(true);
    await frontier.at(momentAt("deep", { hour: "first" }));
    expect(tracksStarted()).toEqual([...ORDER.firstHour, ORDER.deep[0]]);
    await frontier.leave();
  });

  it.each(["surface", "realm"] as const)("counts failures in the Deep after switching from %s", async (area) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const frontier = await playFrontier(momentAt(area));
    await frontier.becomesPlayable();
    for (let failed = 0; failed < 5; failed += 1) await frontier.songFails();
    await frontier.at(momentAt("deep"));
    if (area === "surface") {
      await frontier.wait(OUT_OF_PLACE_MS - 1);
      expect(tracksStarted().at(-1)).toBe(ORDER.realmSurface[5]);
      await frontier.wait(1);
    }
    expect(tracksStarted()).toEqual([...ORDER.realmSurface.slice(0, 6), ORDER.deep[0]]);
    await frontier.songFails();
    expect(tracksStarted().at(-1)).toBe(ORDER.deep[1]);
    for (let failed = 1; failed < ORDER.deep.length; failed += 1) await frontier.songFails();
    await frontier.wait(OUT_OF_PLACE_MS);
    expect(tracksStarted().slice(6)).toEqual(ORDER.deep);
    expect(FakeAudio.last?.paused).toBe(true);
    await frontier.tapsThePage();
    expect(tracksStarted().slice(6)).toEqual([...ORDER.deep, ORDER.deep[0]]);
    await frontier.leave();
  });

  it("keeps the last hour's failures when the Deep extends the rotation", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const frontier = await playFrontier(momentAt("surface", { hour: "last" }));
    await frontier.becomesPlayable();
    for (let failed = 1; failed < ORDER.lastHour.length; failed += 1) await frontier.songFails();
    await frontier.at(momentAt("deep", { hour: "last" }));
    for (let failed = ORDER.lastHour.length; failed <= ORDER.lastHourDeep.length; failed += 1)
      await frontier.songFails();
    expect(tracksStarted()).toEqual(ORDER.lastHourDeep);
    expect(FakeAudio.last?.paused).toBe(true);
    await frontier.leave();
  });

  it("starts Sunrise immediately on leaving the Deep during Signal after four shared failures and No Time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const frontier = await playFrontier(momentAt("deep", { hour: "last" }));
    await frontier.becomesPlayable();
    await frontier.songEnds();
    for (const track of nonEmpty(ORDER.lastHourDeep.slice(1, -1))) {
      expect(tracksStarted().at(-1)).toBe(track);
      await frontier.songFails();
    }
    expect(tracksStarted()).toEqual(ORDER.lastHourDeep);
    await frontier.listenTo(12);
    await frontier.at(momentAt("surface", { hour: "last" }));
    expect(gameStarts().at(-1)).toEqual({ track: SUNRISE, seconds: 0, at: frontier.rule.now });
    await frontier.leave();
  });

  it("waits for a tap on leaving the Deep during No Time after all shared tracks failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const frontier = await playFrontier(momentAt("deep", { hour: "last" }));
    await frontier.becomesPlayable();
    for (const track of nonEmpty(ORDER.lastHour)) {
      expect(tracksStarted().at(-1)).toBe(track);
      await frontier.songFails();
    }
    const attempted = [...ORDER.lastHour, DEEP_LAST_HOUR_TRACKS[0]];
    expect(tracksStarted()).toEqual(attempted);
    await frontier.at(momentAt("surface", { hour: "last" }));
    await frontier.wait(OUT_OF_PLACE_MS);
    expect(tracksStarted()).toEqual(attempted);
    expect(FakeAudio.last?.paused).toBe(true);
    await frontier.tapsThePage();
    expect(gameStarts().at(-1)).toEqual({ track: SUNRISE, seconds: 0, at: frontier.rule.now });
    await frontier.leave();
  });

  it("plays the new area's pool when a run of failed files carries across a move", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const frontier = await playFrontier(momentAt("surface"));
    await frontier.becomesPlayable();
    for (let failed = 1; failed < ORDER.veilHollow.length; failed += 1) await frontier.songFails();
    await frontier.at(momentAt("hollow"));
    await frontier.songFails();
    expect(tracksStarted()).toEqual([...ORDER.realmSurface.slice(0, ORDER.veilHollow.length), ORDER.veilHollow[0]]);
    for (let failed = 1; failed <= ORDER.veilHollow.length; failed += 1) await frontier.songFails();
    expect(tracksStarted().slice(ORDER.veilHollow.length)).toEqual(ORDER.veilHollow);
    await frontier.leave();
  });
});

/** A day's hours in order: over two hours, 90 minutes (its first hour cut by the last), under an hour. */
const DAY_SHAPES: readonly (readonly (DayHour | null)[])[] = [["first", null, "last"], ["first", "last"], ["last"]];
const WAITS_MS = [300, 1_000, 3_000, 6_000, 7_999, 8_000, 9_000, 20_000] as const;

/**
 * One seeded walk of play against the rule: loading (the clock after the music, music turned on after a day's end begins),
 * moves, time, songs heard part way and ending, the day's hours, live turns with and without a day's end, summaries
 * opened later (crossing an hour), and the season ending. Returns the first start that differs from the rule's.
 */
const walkAgainstTheRule = async (seed: number) => {
  const random = seededRandom(seed);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const clockKnownAtStart = random() < 0.5;
  const play = {
    area: pick(AREAS),
    day: clockKnownAtStart ? 3 : (undefined as number | undefined),
    hours: pick(DAY_SHAPES),
    hourAt: 0,
    phase: "day" as DayEndPhase,
    seasonOver: false,
    transition: undefined as "closing" | "dayEnd" | undefined,
  };
  const momentNow = (): FrontierMoment =>
    momentAt(play.area, {
      day: play.day,
      hour: play.day === undefined ? null : play.hours[play.hourAt],
      phase: play.phase,
      ...(play.transition ? { sound: play.transition } : {}),
      ...(play.seasonOver ? { sound: "seasonOver" as const } : {}),
    });
  const frontier = await playFrontier(momentNow());
  let playable = false;
  let firstDifference: string | null = null;
  let startsSeen = 0;
  /** Whatever the model says: a Deep-only last-hour track starts only in the Deep's last hour, not in a later summary. */
  const checkDeepTracks = (step: string) => {
    const moment = momentNow();
    const inDeepLastHour = areaOf(moment) === "deep" && moment.hour === "last" && !silent(moment);
    for (const { track } of startsSoFar().slice(startsSeen))
      if (DEEP_LAST_HOUR_TRACKS.includes(track) && !inDeepLastHour)
        firstDifference ??= `seed ${seed}, ${step}: ${track} started in the ${areaOf(moment)}, hour ${moment.hour}`;
    startsSeen = FakeAudio.created.length;
  };
  const check = (step: string, everyHeaderIn = false) => {
    checkDeepTracks(step);
    if (firstDifference) return;
    const game = everyHeaderIn ? gameStarts() : startsSoFar();
    const rule = frontier.rule.starts;
    const at = game.findIndex((start, index) => differs(start, rule[index]));
    if (at >= 0 || game.length !== rule.length)
      firstDifference = `seed ${seed}, ${step}: start ${at < 0 ? rule.length : at}, game ${JSON.stringify(
        game.at(at < 0 ? game.length - 1 : at),
      )}, rule ${JSON.stringify(rule.at(at < 0 ? rule.length - 1 : at))}`;
  };
  const moveTo = async (next: Partial<typeof play>, step: string) => {
    Object.assign(play, next);
    await frontier.at(momentNow());
    check(step);
  };
  const listen = async () => {
    const heard = frontier.rule.playing()?.seconds;
    if (heard !== undefined) await frontier.listenTo(Math.min(110, heard + 1 + Math.floor(random() * 40)));
  };
  const somethingHappens = async (step: string) => {
    const roll = random();
    if (!playable && roll < 0.15) {
      playable = true;
      await frontier.becomesPlayable();
    } else if (roll < 0.35) {
      if (random() < 0.5) await listen();
      await moveTo({ area: pick(AREAS) }, `${step} move`);
    } else if (roll < 0.5) await frontier.wait(pick(WAITS_MS));
    else if (roll < 0.6) await act(async () => FakeAudio.created.at(-1)?.loadMetadata());
    else if (roll < 0.72) await listen();
    else if (frontier.rule.playing())
      for (let ends = random() < 0.3 ? 2 + Math.floor(random() * 5) : 1; ends > 0; ends -= 1) {
        await frontier.songEnds();
        check(`${step} song ends`);
      }
    check(step);
  };
  const nextDay = () => ({ day: (play.day ?? 3) + 1, hours: pick(DAY_SHAPES), hourAt: 0 });
  const screens = async (step: string) => {
    for (const phase of SCREENS) {
      await moveTo({ phase }, `${step} ${phase}`);
      for (let event = Math.floor(random() * 3); event > 0; event -= 1) await somethingHappens(`${step} ${phase}`);
    }
  };
  const dawn = async (step: string, next: Partial<typeof play>) => {
    await moveTo({ ...next, phase: "dawn" }, `${step} dawn`);
    await frontier.wait(1_400);
    await moveTo({ phase: "day" }, `${step} day`);
  };
  const liveTurn = async (step: string) => {
    const tomorrow = nextDay();
    await moveTo({ transition: "closing" }, step + " closing");
    await frontier.wait(3000);
    play.transition = undefined;
    if (random() < 0.5) {
      await moveTo({ ...tomorrow, transition: "dayEnd" }, `${step} number`);
      if (random() < 0.5) await moveTo({ area: pick(AREAS) }, `${step} move before the veil`);
      await frontier.wait(pick([250, 500, 900]));
      play.transition = undefined;
      await screens(step);
      await dawn(step, {});
    } else {
      await screens(step);
      await dawn(step, tomorrow);
    }
  };
  const viewerTurn = async (step: string) => {
    await moveTo({ transition: "closing" }, step + " closing");
    await frontier.wait(3000);
    await moveTo({ ...nextDay(), transition: undefined }, `${step} number`);
    for (let event = 1 + Math.floor(random() * 4); event > 0; event -= 1) await somethingHappens(`${step} viewer`);
  };
  const laterSummary = async (step: string) => {
    await moveTo({ phase: "summary" }, `${step} later summary`);
    for (const phase of ["summary", "nightfall", "black"] as const) {
      await moveTo({ phase }, `${step} later ${phase}`);
      if (random() < 0.4 && play.day !== undefined && play.hourAt < play.hours.length - 1)
        await moveTo({ hourAt: play.hourAt + 1 }, `${step} later hour`);
      for (let event = Math.floor(random() * 3); event > 0; event -= 1) await somethingHappens(`${step} later`);
    }
    await dawn(step, {});
  };

  for (let step = 0; step < 120 && !firstDifference; step += 1) {
    const roll = random();
    const name = `step ${step}`;
    const inLastHour = play.day !== undefined && play.hours[play.hourAt] === "last";
    if (play.day === undefined && !play.seasonOver && roll < 0.1) await moveTo({ day: 3 }, `${name} clock`);
    else if (roll < 0.08 && play.day !== undefined && play.hourAt < play.hours.length - 1)
      await moveTo({ hourAt: play.hourAt + 1 }, `${name} hour`);
    else if (roll < 0.16 && inLastHour) await pick([liveTurn, liveTurn, viewerTurn] as const)(name);
    else if (roll < 0.19 && play.day !== undefined) await laterSummary(name);
    else if (roll < 0.195 && play.day !== undefined && step > 60)
      await moveTo({ day: undefined, seasonOver: true }, `${name} season ends`);
    else if (!playable && roll > 0.95 && play.phase === "day") {
      playable = true;
      await frontier.becomesPlayable();
      check(`${name} playable`);
    } else await somethingHappens(name);
  }
  if (!playable) await frontier.becomesPlayable();
  check("at the end", true);
  const starts = gameStarts().length;
  await frontier.leave();
  return { firstDifference, starts };
};

const RULE_SEEDS = Array.from({ length: 100 }, (_, index) => index + 1);

describe("Frontier's music, walked at random against its rule", () => {
  it.each(RULE_SEEDS)("starts each track the rule names, from its second, when it names it (seed %i)", async (seed) => {
    const { firstDifference, starts } = await walkAgainstTheRule(seed);
    expect(firstDifference).toBeNull();
    expect(starts).toBeGreaterThan(5);
  });
});
