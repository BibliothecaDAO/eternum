import { gameRegistryRow } from "../../../../packages/core/src/test-support/game-registry";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  configManager,
  getBlockTimestamp,
  readDefaultTick,
  ResourceManager,
  setBlockTimestampSource,
  setChainProvenTimestampSource,
} from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { bindChainTime } from "./chain-time-binding";
import { createGameSyncObserver } from "./game-sync-observer";

const HEAD_SECONDS = 1_787_000_000;

beforeEach(() => {
  vi.spyOn(configManager, "getTick").mockReturnValue(1);
  useChainTimeStore.setState({ nowMs: null });
});
afterEach(() => {
  setBlockTimestampSource(null);
  setChainProvenTimestampSource(null);
  vi.restoreAllMocks();
});

it("has no chain time before a confirmed head, and never guesses one from the local clock", () => {
  bindChainTime();
  expect(useChainTimeStore.getState().nowMs).toBeNull();
  expect(() => getBlockTimestamp()).toThrow("Chain time is not known yet");
  expect(readDefaultTick()).toBeUndefined();
});

it("reads one chain time for countdowns and balances alike: the newest head, pre-confirmed included", () => {
  bindChainTime();
  const observer = createGameSyncObserver({ reportProgress: () => undefined, onSetupCompleted: () => undefined });
  const confirmedAt = HEAD_SECONDS + 52;
  const preconfirmedAt = confirmedAt + 2;

  observer.onHead?.({ block: 32_944, preconfirmed: false, timestamp: confirmedAt });
  observer.onHead?.({ block: 32_945, preconfirmed: true, timestamp: preconfirmedAt });
  observer.onHead?.({ block: 32_945, preconfirmed: false, timestamp: confirmedAt + 1 });

  const { currentBlockTimestamp, currentDefaultTick } = getBlockTimestamp();
  expect(currentBlockTimestamp).toBe(preconfirmedAt);
  expect(currentDefaultTick).toBe(preconfirmedAt);
  expect(readDefaultTick()).toBe(preconfirmedAt);
});

it("keeps chain time where Herald's head put it while a realm's production waits for the main phase", async () => {
  // Game 6: the roster settled at 06:42, the main phase opened at 06:47:08. A balance read at entry treated the
  // producer as settled at the start, and the clock jumped four minutes ahead of the chain.
  bindChainTime();
  const startsAt = HEAD_SECONDS + 240;
  useChainTimeStore.getState().anchor({ timestamp: HEAD_SECONDS * 1000, source: "herald-head" });
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 1, complete: true, actor: null, timestamp: HEAD_SECONDS });
  const fact = (key: string, model: string, value: Record<string, unknown>) => ({ key, model, value });
  store.applyFacts([
    fact("0x1", "ResourceWeight", { game_id: 1, entity_id: 7, capacity: (1n << 128n) - 1n, weight: 0n }),
    fact("0x1", "ResourceProduction", {
      remainder: 0,

      game_id: 1,
      entity_id: 7,
      resource_type: 23,
      building_count: 1,
      production_rate: 2n,
      output_amount_left: 10n,
      last_settled_at: HEAD_SECONDS - 60,
    }),
    fact("0x2", "SliceRules", {
      ...release.definition.rules,
      game_id: 1,
      mode_rules: nativeRuleConstants.PRODUCTION_START,
      day_unit_seconds: 0,
    }),
    fact(
      "0x2",
      "GameRegistry",
      gameRegistryRow({
        start_settling_at: String(HEAD_SECONDS - 60),
        start_main_at: String(startsAt),
        scheduled_end_at: String(startsAt + 3600),
        end_at: String(startsAt + 3600),
      }),
    ),
  ]);

  expect(new ResourceManager(store, 7, 1).balanceWithProduction(HEAD_SECONDS, 23)?.balance).toBe(0);
  await new Promise((settled) => setTimeout(settled, 0));

  expect(Math.floor((useChainTimeStore.getState().nowMs ?? 0) / 1000)).toBe(HEAD_SECONDS);
  expect(getBlockTimestamp().currentBlockTimestamp).toBeLessThan(startsAt);
});
