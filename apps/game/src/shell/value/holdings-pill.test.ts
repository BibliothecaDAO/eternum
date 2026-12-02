import { describe, expect, it } from "vitest";

import type { DirectoryGame } from "../herald";
import { shopGameOf } from "../shop/fragments-route";
import { holdingsOf } from "./holdings-pill";

const REALM = { entity_id: 7, category: 1, realm_id: 3098, level: 1 };
const game = (game_id: number, name: string, fragments: number | null, ancient_seal: boolean, realm = false) =>
  ({
    chainId: "0xa",
    game_id,
    name,
    mode: "frontier",
    status: "Live",
    clock_scale: 1,
    clock: { start_settling_at: 0, start_main_at: game_id, scheduled_end_at: 9_000, end_at: 9_000 },
    player_state: {
      registered: realm,
      settled: realm,
      held_realm_id: null,
      has_home_source: false,
      taken_realm_ids: [],
      structures: realm ? [REALM] : [],
      fragments,
      ancient_seal,
    },
  }) as unknown as DirectoryGame;

describe("the top bar's Fragments and Ancient Seal", () => {
  it("are the season's, even while the player also plays the testnet", () => {
    const season = game(1, "frontier-1", 40, false);
    const testnet = game(2, "testnet-2", 1_500, true, true);
    expect(holdingsOf([testnet, season], null)).toEqual({ fragments: 40, ancientSeal: false });
  });

  it("are the shop's game's while the shop sells for one, the game its purchases credit", () => {
    const season = game(1, "frontier-1", 40, false);
    const testnet = game(3, "testnet-3", 1_800, false, true);
    expect(holdingsOf([testnet, season], { chainId: "0xa", gameId: 3 })).toEqual({
      fragments: 1_800,
      ancientSeal: false,
    });
    expect(holdingsOf([testnet, season], { chainId: "0xb", gameId: 3 })).toBeNull();
  });

  it("are the game the shop sells for when its link names none: the season, even before it is live", () => {
    const upcoming = { ...game(3, "frontier-3", 0, false), status: "Registration" } as DirectoryGame;
    const live = game(2, "testnet-2", 1_500, true, true);
    expect(holdingsOf([upcoming, live], shopGameOf("", [upcoming, live]))).toEqual({
      fragments: 0,
      ancientSeal: false,
    });
    expect(holdingsOf([upcoming, live], shopGameOf("?chain=0xa&game=2", [upcoming, live]))).toEqual({
      fragments: 1_500,
      ancientSeal: true,
    });
  });

  it("are the live testnet's when no season runs, never an ended one's, whatever the directory's order", () => {
    const ended = { ...game(1, "testnet-1", 90, false, true), status: "Ended" } as DirectoryGame;
    const live = game(2, "testnet-2", 1_500, true, true);
    expect(holdingsOf([ended, live], null)).toEqual({ fragments: 1_500, ancientSeal: true });
    expect(holdingsOf([live, ended], null)).toEqual({ fragments: 1_500, ancientSeal: true });
  });

  it("are the live testnet's while the season is still in registration, and the season's once it is live", () => {
    const upcoming = { ...game(3, "frontier-3", 0, false), status: "Registration" } as DirectoryGame;
    const live = game(2, "testnet-2", 1_500, true, true);
    expect(holdingsOf([upcoming, live], null)).toEqual({ fragments: 1_500, ancientSeal: true });
    expect(holdingsOf([{ ...upcoming, status: "Live" } as DirectoryGame, live], null)).toEqual({
      fragments: 0,
      ancientSeal: false,
    });
    expect(holdingsOf([upcoming], null)).toEqual({ fragments: 0, ancientSeal: false });
  });

  it("keeps an on-chain Ancient Seal even where the game sells no Fragments, and shows nothing when neither is held", () => {
    expect(holdingsOf([game(1, "frontier-1", null, true)], null)).toEqual({ fragments: null, ancientSeal: true });
    expect(holdingsOf([game(1, "frontier-1", null, false)], null)).toBeNull();
    expect(holdingsOf([], null)).toBeNull();
  });
});
