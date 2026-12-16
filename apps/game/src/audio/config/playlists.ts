import type { GameModeName } from "@bibliothecadao/types";
import type { DayHour } from "@/ui/features/frontier/hud/day-clock";

/** Where a Frontier player is: the Realm board, or a layer of the map. */
export type FrontierArea = "realm" | "surface" | "veil" | "hollow" | "deep";

export type FrontierPoolKey =
  | "frontier.realm-surface"
  | "frontier.veil-hollow"
  | "frontier.deep"
  | "frontier.first-hour"
  | "frontier.last-hour"
  | "frontier.last-hour-deep";

/** The lists `MusicRouter` plays: the app's outside a match, Blitz's and Eternum's inside one. Frontier plays its pools. */
export type PlaylistKey = "app" | Exclude<GameModeName, "frontier">;

type PlaylistOrder = "sequence" | "shuffle";

interface Playlist {
  order: PlaylistOrder;
  tracks: readonly string[];
}

interface FrontierPool {
  areas: readonly FrontierArea[];
  /** The hour of the day it plays in, in place of the area's own pool; none, it plays all day. */
  hour?: DayHour;
  /** It plays on from this pool's rotation: that pool's tracks, then its own, keeping that pool's place. */
  after?: FrontierPoolKey;
  /** In the order they play, starting over after the last. */
  tracks: readonly string[];
}

export const FRONTIER_POOLS: Record<FrontierPoolKey, FrontierPool> = {
  "frontier.realm-surface": {
    areas: ["realm", "surface"],
    tracks: [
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
  },
  "frontier.veil-hollow": {
    areas: ["veil", "hollow"],
    tracks: [
      "music.birds_paradise",
      "music.frostfall",
      "music.undertow",
      "music.the_winding_stair",
      "music.monophonic_mixtape_13",
      "music.cha_cha_chi",
      "music.bumu_bun",
    ],
  },
  "frontier.deep": {
    areas: ["deep"],
    tracks: [
      "music.order_of_rage",
      "music.cold_ledger",
      "music.stalemate",
      "music.watchfires",
      "music.the_engine_below",
      "music.monophonic_mixtape_10",
    ],
  },
  "frontier.first-hour": {
    areas: ["realm", "surface", "veil", "hollow"],
    hour: "first",
    tracks: [
      "music.celestial_shores",
      "music.rain_pool",
      "music.ash_light",
      "music.empty_fields",
      "music.dew_on_the_wall",
    ],
  },
  "frontier.last-hour": {
    areas: ["realm", "surface", "veil", "hollow", "deep"],
    hour: "last",
    tracks: [
      "music.sunrise_ill_never_see",
      "music.light_through_darkness",
      "music.order_of_anger",
      "music.sand_runs",
      "music.last_light",
    ],
  },
  "frontier.last-hour-deep": {
    areas: ["deep"],
    hour: "last",
    after: "frontier.last-hour",
    tracks: ["music.no_time", "music.signal"],
  },
};

export const PLAYLISTS = {
  app: {
    order: "sequence",
    tracks: ["music.daybreak", "music.morning_ember", "music.wanderers_chronicle"],
  },
  blitz: {
    order: "shuffle",
    tracks: [
      "music.monophonic_mixtape_09",
      "music.monophonic_mixtape_10",
      "music.monophonic_mixtape_13",
      "music.monophonic_mixtape_14",
      "music.cha_cha_chi",
      "music.bumu_bun",
      "music.blitz",
    ],
  },
  eternum: {
    order: "shuffle",
    tracks: [
      "music.shadow_song",
      "music.cha_cha_chi",
      "music.twilight_harvest",
      "music.strangers_arrival",
      "music.shining_realms",
      "music.monophonic_mixtape_09",
      "music.monophonic_mixtape_10",
      "music.monophonic_mixtape_14",
    ],
  },
} as const satisfies Record<PlaylistKey, Playlist>;

export const FRONTIER_POOL_KEYS = Object.keys(FRONTIER_POOLS) as FrontierPoolKey[];
