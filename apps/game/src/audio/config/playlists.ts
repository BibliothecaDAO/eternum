import type { GameModeName, MapLayer } from "@bibliothecadao/types";

export type FrontierSlot =
  | "frontier.realm.morning"
  | "frontier.realm.day"
  | "frontier.realm.evening"
  | "frontier.realm.last-hour"
  | "frontier.realm.bane"
  | "frontier.surface"
  | "frontier.surface.last-hour"
  | "frontier.veil"
  | "frontier.hollow"
  | "frontier.deep"
  | "frontier.rollover";

export type PlaylistKey = "app" | Exclude<GameModeName, "frontier"> | FrontierSlot;

type PlaylistOrder = "sequence" | "shuffle";

export interface Playlist {
  place: string;
  order: PlaylistOrder;
  tracks: readonly string[];
}

export const PLAYLISTS = {
  app: {
    place: "app",
    order: "sequence",
    tracks: ["music.daybreak", "music.morning_ember", "music.wanderers_chronicle"],
  },
  blitz: {
    place: "blitz",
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
    place: "eternum",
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
  "frontier.realm.morning": {
    place: "realm",
    order: "sequence",
    tracks: ["music.birds_paradise", "music.happy_realm"],
  },
  "frontier.realm.day": {
    place: "realm",
    order: "sequence",
    tracks: ["music.shining_realms", "music.wanderers_chronicle"],
  },
  "frontier.realm.evening": { place: "realm", order: "sequence", tracks: ["music.twilight_harvest"] },
  "frontier.realm.last-hour": { place: "realm", order: "sequence", tracks: ["music.light_through_darkness"] },
  "frontier.realm.bane": { place: "realm", order: "sequence", tracks: ["music.shadow_song"] },
  "frontier.surface": {
    place: "surface",
    order: "sequence",
    tracks: ["music.strangers_arrival", "music.beyond_horizon"],
  },
  "frontier.surface.last-hour": { place: "surface", order: "sequence", tracks: ["music.order_of_anger"] },
  "frontier.veil": { place: "veil", order: "sequence", tracks: ["music.celestial_shores"] },
  "frontier.hollow": { place: "hollow", order: "sequence", tracks: ["music.frostfall"] },
  "frontier.deep": { place: "deep", order: "sequence", tracks: ["music.order_of_rage", "music.nomads_ballad"] },
  "frontier.rollover": { place: "rollover", order: "sequence", tracks: ["music.rain_pool"] },
} as const satisfies Record<PlaylistKey, Playlist>;

export const FRONTIER_MAP_SLOTS = {
  0: "frontier.surface",
  1: "frontier.veil",
  2: "frontier.hollow",
  3: "frontier.deep",
} as const satisfies Record<MapLayer, FrontierSlot>;

export const isSamePlace = (a: PlaylistKey, b: PlaylistKey) => PLAYLISTS[a].place === PLAYLISTS[b].place;
