import type { GameModeId } from "@/config/game-modes";

export type PlaylistKey = GameModeId | "app";

type PlaylistOrder = "sequence" | "shuffle";

export interface Playlist {
  order: PlaylistOrder;
  tracks: readonly string[];
}

export const PLAYLISTS = {
  app: {
    order: "sequence",
    tracks: ["music.daybreak", "music.morning_ember", "music.wanderers_chronicle"],
  },
  frontier: {
    order: "shuffle",
    tracks: [
      "music.birds_paradise",
      "music.happy_realm",
      "music.shining_realms",
      "music.wanderers_chronicle",
      "music.twilight_harvest",
      "music.light_through_darkness",
      "music.shadow_song",
      "music.strangers_arrival",
      "music.beyond_horizon",
      "music.order_of_anger",
      "music.celestial_shores",
      "music.frostfall",
      "music.order_of_rage",
      "music.nomads_ballad",
      "music.rain_pool",
    ],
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
