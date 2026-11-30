// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { executeGameplayAccountTransaction } from "@bibliothecadao/eternum/game-client";
import { encodeNativeCommand } from "@bibliothecadao/provider";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import {
  battleTargetScenario,
  deepArmyBattleScenario,
  RIVAL_DEEP_ARMY,
} from "@/testing/frontier/battle-target-scenario";
import { LAB_GAME } from "@/testing/frontier/facts";
import { installLabChain } from "./lab-chain";
import { ruinFightScenario } from "./ruin-fight-scenario";

it("sends a ruin fight through the lab account with its payout events separate from persistent facts", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ shard: null })),
  );
  const startedAt = Date.now();
  const scenario = await installLabChain(ruinFightScenario, startedAt);
  const span = encodeNativeCommand(nativeBindings.commandAbi, {
    kind: "BattleGuard",
    value: { attacker_id: SPIRE_ARMY, defender_id: SITE },
  });
  const errors = vi.spyOn(console, "error");
  vi.useFakeTimers();
  try {
    await executeGameplayAccountTransaction({
      account: useAccountStore.getState().account!,
      calls: { contractAddress: "0x1ab", entrypoint: "play", calldata: ["1", "3", String(span.length), ...span] },
      shard: { chainId: LAB_GAME.chainId, l2GasBound: BigInt("0x47868c00") },
    });
    await vi.advanceTimersByTimeAsync(300);
    const sent = window.__labChain!.sent.at(-1)!;
    expect(sent.command.kind).toBe("BattleGuard");
    const stories = sent.answered.filter(({ model }) => model === "StoryEvent").map(({ value }) => value);
    expect(stories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ story: { SitePayout: expect.objectContaining({ site_id: SITE }) } }),
        expect.objectContaining({
          story: { RelicCollected: expect.objectContaining({ outcome: { Collected: null } }) },
        }),
      ]),
    );
    expect(sent.answered.find(({ model }) => model === "BattleEvent")?.value).toMatchObject({ defender_id: SITE });
    expect(errors).not.toHaveBeenCalled();
    const failure = new Error("original lab answer refused");
    scenario.answer = () => {
      throw failure;
    };
    const messages: Record<string, unknown>[] = [];
    const socket = new WebSocket(LAB_GAME.url.replace(/^http/, "ws"));
    socket.onmessage = (event) => messages.push(JSON.parse(String(event.data)));
    vi.setSystemTime(startedAt + 1000);
    const rejectedSend = await executeGameplayAccountTransaction({
      account: useAccountStore.getState().account!,
      calls: { contractAddress: "0x1ab", entrypoint: "play", calldata: ["1", "3", String(span.length), ...span] },
      shard: { chainId: LAB_GAME.chainId, l2GasBound: BigInt("0x47868c00") },
    });
    await vi.advanceTimersByTimeAsync(300);
    expect(window.__labChain!.sent).toHaveLength(1);
    expect(window.__labChain!.rejected).toEqual([
      expect.objectContaining({
        command: sent.command,
        at: scenario.startsAt + 1,
        error: { name: "Error", message: failure.message, stack: failure.stack },
      }),
    ]);
    expect(messages).toContainEqual(
      expect.objectContaining({
        type: "tx",
        hash: rejectedSend.transaction_hash,
        status: "REJECTED",
        status_class: "GAMEPLAY_REJECTED",
        revert_reason: failure.message,
      }),
    );
    expect(errors).toHaveBeenLastCalledWith("[lab chain] rejected", sent.command, "at", scenario.startsAt + 1, failure);
  } finally {
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});

it("emits BattleEvent rows from battleTargetScenario and deepArmyBattleScenario", () => {
  const siteScenario = battleTargetScenario();
  const siteAnswer = siteScenario.answer(
    { kind: "BattleGuard", fields: { attacker_id: String(SPIRE_ARMY), defender_id: String(SITE) }, span: [] },
    siteScenario.store,
    siteScenario.startsAt,
  );
  expect(siteAnswer.find(({ model }) => model === "BattleEvent")?.value).toMatchObject({
    version: 1,
    game_id: 1,
    attacker_id: String(SPIRE_ARMY),
    defender_id: String(SITE),
    max_reward: [],
  });

  const armyScenario = deepArmyBattleScenario();
  const armyAnswer = armyScenario.answer(
    { kind: "Battle", fields: { attacker_id: String(SPIRE_ARMY), defender_id: String(RIVAL_DEEP_ARMY) }, span: [] },
    armyScenario.store,
    armyScenario.startsAt,
  );
  expect(armyAnswer.find(({ model }) => model === "BattleEvent")?.value).toMatchObject({
    version: 1,
    game_id: 1,
    attacker_id: String(SPIRE_ARMY),
    defender_id: String(RIVAL_DEEP_ARMY),
    max_reward: [],
  });
});
