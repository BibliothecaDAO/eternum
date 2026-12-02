import playerAccount from "../../../../contracts/l3/player-account/class-hash.json";
import { expect, it, vi } from "vitest";

vi.mock("@/runtime/world/shards", () => ({ requireOpenShard: async () => undefined }));
const hashes = vi.hoisted(() => ({ count: 0 }));
vi.mock("@realms-world/identity/account", async (original) => {
  const account = await original<typeof import("@realms-world/identity/account")>();
  return {
    ...account,
    realmsAccountAddress: (...inputs: Parameters<typeof account.realmsAccountAddress>) => {
      hashes.count += 1;
      return account.realmsAccountAddress(...inputs);
    },
  };
});

import { type DirectoryGame, fetchDirectories, nextOpenGame, realmsPlayerOf } from "./herald";

const requests: string[] = [];
vi.stubGlobal("fetch", async (input: string) => {
  requests.push(input);
  return Response.json({
    shard: {
      url: "https://shard-a.test",
      chainId: "0xa",
      games: [{ game_id: 1, mode: "blitz", status: "Live", player_state: { registered: true } }],
      held_realm_id: null,
      has_home_source: false,
      taken_realm_ids: [],
      fragments: null,
      ancient_seal: false,
    },
  });
});

it("asks our directory for the signed-in player's state on every shard, and for nothing when signed out", async () => {
  // The player is the session's account on our shards, known before any game is joined.
  const guardian = {
    publicKey: "0x20b94f1f60aabd0d7538bc5d78b95829603d1c969220385992772be5283ca76",
    accountClassHash: playerAccount.accountClassHash,
  };
  const player = realmsPlayerOf("0x4dcca33a9dcd23f3d11f33c2082297968809f3600f2ea26493e52000233bac8", guardian);
  expect(player).toBe("0x7135b0375449f4d4ba792fb0ed683f501002ec64aa8c742dc90071b5f014992");
  expect(realmsPlayerOf(undefined, guardian)).toBeNull();
  const signedIn = await fetchDirectories(player);
  expect(requests).toEqual([`/api/directory?player=${player}`]);
  expect(signedIn.games.map((game) => [game.chainId, game.game_id, game.player_state?.registered])).toEqual([
    ["0xa", 1, true],
  ]);

  requests.splice(0);
  await fetchDirectories(null);
  expect(requests).toEqual(["/api/directory"]);
});

it("gives each signed-in player and guardian their own account, asked in any order", () => {
  const guardian = {
    publicKey: "0x20b94f1f60aabd0d7538bc5d78b95829603d1c969220385992772be5283ca76",
    accountClassHash: playerAccount.accountClassHash,
  };
  const first = "0x4dcca33a9dcd23f3d11f33c2082297968809f3600f2ea26493e52000233bac8";
  const player = "0x7135b0375449f4d4ba792fb0ed683f501002ec64aa8c742dc90071b5f014992";

  expect(realmsPlayerOf(first, guardian)).toBe(player);
  const other = realmsPlayerOf("0x1234", guardian);
  const otherGuardian = realmsPlayerOf(first, { ...guardian, publicKey: "0x99" });
  expect(new Set([player, other, otherGuardian]).size).toBe(3);
  expect(realmsPlayerOf("0x1234", guardian)).toBe(other);
  expect(realmsPlayerOf(first, guardian)).toBe(player);
});

it("works out each player's account once, however many players a room asks for in turn", () => {
  const guardian = { publicKey: "0x77", accountClassHash: playerAccount.accountClassHash };
  const speakers = Array.from({ length: 8 }, (_, index) => `0x${(0x500 + index).toString(16)}`);
  const hashedBefore = hashes.count;

  const rounds = [0, 1, 2].map(() => speakers.map((speaker) => realmsPlayerOf(speaker, guardian)));

  expect(hashes.count - hashedBefore).toBe(8);
  expect(new Set(rounds[0]).size).toBe(8);
  expect(rounds[2]).toEqual(rounds[0]);
});

it("points the player at a game they can enter now, a live Frontier season first, else the soonest still registering", () => {
  const game = (overrides: Partial<DirectoryGame>) =>
    ({
      chainId: "0xa",
      game_id: 1,
      mode: "blitz",
      status: "Registration",
      clock: { start_main_at: 500 },
      ...overrides,
    }) as DirectoryGame;
  const registering = game({ game_id: 2, clock: { start_main_at: 400 } } as Partial<DirectoryGame>);
  const season = game({
    game_id: 3,
    mode: "frontier",
    status: "Live",
    clock: { start_main_at: 100 },
  } as Partial<DirectoryGame>);
  // A live Blitz without the player on its roster is theirs to watch, not to enter.
  const othersBlitz = game({
    game_id: 4,
    status: "Live",
    clock: { start_main_at: 50 },
  } as Partial<DirectoryGame>);
  expect(nextOpenGame([registering, othersBlitz, season])?.game_id).toBe(3);
  expect(nextOpenGame([registering, othersBlitz])?.game_id).toBe(2);
  expect(nextOpenGame([othersBlitz])).toBeUndefined();
});
