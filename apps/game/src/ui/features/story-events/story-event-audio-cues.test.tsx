import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configManager } from "@bibliothecadao/eternum";
import { expect, it, vi } from "vitest";
import { AudioManager } from "@/audio/core/AudioManager";
import { acceptGameSyncStoryEvent, resetGameSyncStoryEvents } from "@/hooks/store/use-story-events-store";
import { installLabGame, PLAYER } from "@/testing/frontier/fixture-game";
import { InGame } from "@/testing/in-game";
import { readsSettled } from "@/testing/settles";
import { StoryEventAudioCues } from "./story-event-audio-cues";

vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum/game-client")>()),
  requireShard: () => ({ url: "http://herald.test", chainId: "0x1", worldAddress: "0xabc" }),
  fetchHeraldGameHistory: async () => ({ items: [], complete_through_block: 1, limit: 350, next_cursor: null }),
}));
vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: async () => ({}),
}));

const tell = (id: number, model: string, payload: object, age = 0, index = 0) => {
  const hash = "0x" + id.toString(16);
  acceptGameSyncStoryEvent(
    {
      model,
      key: hash,
      value: {
        game_id: 1,
        timestamp: Math.floor(Date.now() / 1000) - age,
        tx_hash: hash,
        event_position: { block_number: id + 1, transaction_hash: hash, transaction_index: 0, event_index: index },
        ...payload,
      },
    } as never,
    { chainId: "0x1", worldAddress: "0xabc", gameId: 1 },
    { block: id + 1, preconfirmed: false },
  );
};
const battle = (id: number, winner_id: number, age = 0) =>
  tell(
    id,
    "BattleEvent",
    {
      attacker_id: 900,
      defender_id: 7,
      attacker: { player: PLAYER, before: 10, after: winner_id === 1 ? 1 : 0 },
      defender: { player: "0x2", before: 10, after: winner_id === 2 ? 1 : 0 },
      attacker_owner: 1,
      defender_owner: 2,
      winner_id,
    },
    age,
  );

const listen = async (mode: "frontier" | "blitz", check: (heard: () => string[]) => Promise<void>) => {
  const store = installLabGame(mode, false);
  configManager.setActiveGame(1);
  configManager.setStore(store);
  const audio = AudioManager.getInstance();
  const leave = mode === "frontier" ? audio.mountFrontier() : () => {};
  const play = vi.spyOn(audio, "playStinger").mockResolvedValue();
  const root = createRoot(document.createElement("div"));
  const client = new QueryClient();
  try {
    battle(1, 1);
    await act(async () =>
      root.render(
        <InGame store={store} player={PLAYER}>
          <QueryClientProvider client={client}>
            <StoryEventAudioCues />
          </QueryClientProvider>
        </InGame>,
      ),
    );
    await readsSettled(client);
    await check(() => play.mock.calls.map(([id]) => id));
  } finally {
    await act(async () => root.unmount());
    client.clear();
    resetGameSyncStoryEvents();
    play.mockRestore();
    leave();
  }
};

it.each(["frontier", "blitz"] as const)("plays new personal outcomes once in %s", (mode) =>
  listen(mode, async (heard) => {
    await act(async () => battle(2, 0));
    await act(async () => battle(3, 2));
    await act(async () => battle(4, 1));
    await act(async () => tell(5, "RaidEvent", { target_owner: PLAYER, player: "0x2", structure_id: 7 }));
    await act(async () =>
      tell(6, "StoryEvent", {
        entity_id: 7,
        owner: "0x2",
        story: { StructureCapturedStory: { previous_owner: PLAYER, new_owner: "0x2" } },
      }),
    );
    await act(async () => tell(7, "RaidEvent", { target_owner: "0x2", player: PLAYER, structure_id: 8 }));
    await act(async () => battle(8, 1, 21));
    await act(async () => battle(4, 1));
    expect(heard()).toEqual(
      mode === "frontier"
        ? ["combat.draw", "combat.defeat", "combat.victory", "realm.raided", "realm.raided"]
        : ["combat.defeat", "combat.defeat", "combat.victory"],
    );
  }),
);

const site = 900;
const guardBattle = (attacker: string, defender: string, armyLeft: number, guardLeft: number, winner_id: number) => ({
  attacker_id: 41,
  defender_id: site,
  attacker_owner: 8,
  defender_owner: 7,
  attacker: { player: attacker, before: "2000", after: String(armyLeft) },
  defender: { player: defender, before: "1000", after: String(guardLeft) },
  winner_id,
});

it("judges a Frontier guard by who survived when the winning site differs from the guard's home", () =>
  listen("frontier", async (heard) => {
    await act(async () => tell(2, "BattleEvent", guardBattle("0x2", PLAYER, 0, 500, site)));
    await act(async () => tell(3, "BattleEvent", guardBattle("0x2", PLAYER, 500, 0, 8)));
    await act(async () => tell(4, "BattleEvent", guardBattle("0x2", PLAYER, 500, 200, 0)));
    await act(async () => tell(5, "BattleEvent", guardBattle("0x2", PLAYER, 0, 0, 0)));
    expect(heard()).toEqual(["combat.victory", "combat.defeat", "combat.draw", "combat.draw"]);
  }));

it.each(["capture first", "battle first"])("sounds the last guard's fight once per Frontier listener, %s", (order) =>
  listen("frontier", async (heard) => {
    const [captureIndex, battleIndex] = order === "capture first" ? [3, 4] : [4, 3];
    const take = (tx: number, new_owner: string, previous_owner: string, age = 0) =>
      tell(
        tx,
        "StoryEvent",
        {
          entity_id: site,
          owner: new_owner,
          story: { StructureCapturedStory: { previous_owner, new_owner } },
        },
        age,
        captureIndex,
      );
    const receipt = (tx: number, attacker: string, defender: string, age = 0) => {
      const capture = () => take(tx, attacker, defender, age);
      const fight = () => tell(tx, "BattleEvent", guardBattle(attacker, defender, 1500, 0, 8), age, battleIndex);
      if (order === "capture first") {
        capture();
        fight();
      } else {
        fight();
        capture();
      }
    };
    await act(async () => receipt(2, PLAYER, "0x2"));
    expect(heard()).toEqual(["combat.victory"]);
    await act(async () => receipt(3, "0x2", PLAYER));
    expect(heard()).toEqual(["combat.victory", "realm.raided"]);
    await act(async () => take(4, PLAYER, "0x2"));
    await act(async () => receipt(5, PLAYER, "0x2", 21));
    await act(async () => receipt(6, "0x2", PLAYER, 21));
    await act(async () => receipt(7, "0x3", "0x2"));
    await act(async () => receipt(2, PLAYER, "0x2"));
    await act(async () => receipt(3, "0x2", PLAYER));
    expect(heard()).toEqual(["combat.victory", "realm.raided"]);
  }),
);
