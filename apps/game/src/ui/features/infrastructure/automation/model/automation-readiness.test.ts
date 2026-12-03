import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResourcesIds, RESOURCE_PRECISION } from "@bibliothecadao/types";
import type { ResourceManager } from "@bibliothecadao/eternum";
import { AutomationUnavailable, readAutomationBalance, readAutomationGameId } from "./automation-readiness";
import { useTransferAutomationStore } from "@/hooks/store/use-transfer-automation-store";
import { useAutomationStore } from "@/hooks/store/use-automation-store";

const config = vi.hoisted(() => ({
  getSeasonConfig: vi.fn(),
}));
vi.mock("@bibliothecadao/eternum", () => ({
  configManager: config,
  getBlockTimestamp: () => ({ currentBlockTimestamp: 100 }),
}));
beforeEach(() => {
  config.getSeasonConfig.mockReset().mockReturnValue({ startSettlingAt: 10, startMainAt: 20, endAt: 30 });
  useTransferAutomationStore.setState({ entries: {} });
});
const resources = (balance?: number) =>
  ({ balanceWithProduction: () => (balance === undefined ? undefined : { balance }) }) as unknown as ResourceManager;

describe("automation readiness", () => {
  it("preserves a synchronized zero balance as usable data", () => {
    expect(readAutomationBalance(resources(0), 1, ResourcesIds.Wood)).toBe(0);
    expect(readAutomationBalance(resources(2 * RESOURCE_PRECISION), 1, ResourcesIds.Wood)).toBe(2);
  });
  it("returns typed unavailability instead of a zeroed balance", () => {
    expect(() => readAutomationBalance(resources(), 1, ResourcesIds.Wood)).toThrow(
      new AutomationUnavailable({ message: "Wood balance is not synchronized." }),
    );
  });
  it("does not create transfers under an unknown game", () => {
    config.getSeasonConfig.mockImplementation(() => {
      throw new Error("not synchronized");
    });
    expect(readAutomationGameId()).toMatchObject({ _tag: "Failure", failure: { _tag: "AutomationUnavailable" } });
    expect(() =>
      useTransferAutomationStore
        .getState()
        .add({ sourceEntityId: "1", destinationEntityId: "2", resourceIds: [ResourcesIds.Wood], intervalMinutes: 1 }),
    ).toThrow(AutomationUnavailable);
    expect(useTransferAutomationStore.getState().entries).toEqual({});
  });
  it("drops persisted entries with unknown or missing game identity without relabeling them", async () => {
    const migrate = useTransferAutomationStore.persist.getOptions().migrate!;
    const result = await migrate(
      { entries: { missing: {}, unknown: { gameId: "unknown" }, known: { gameId: "10-20-30" } } },
      0,
    );
    expect(Object.keys((result as { entries: object }).entries)).toEqual(["known"]);
  });
  it("keeps production explicitly unready before config and preserves known saved identity until pruning", async () => {
    expect(useAutomationStore.getInitialState().gameId).toBeNull();
    config.getSeasonConfig.mockImplementation(() => {
      throw new Error("not synchronized");
    });
    const migrate = useAutomationStore.persist.getOptions().migrate!;
    expect(await migrate({ gameId: "unknown", realms: {} }, 9)).toEqual({
      gameId: null,
      realms: {},
      nextRunTimestamp: null,
    });
    expect(await migrate({ gameId: "10-20-30", realms: {} }, 9)).toEqual({
      gameId: "10-20-30",
      realms: {},
      nextRunTimestamp: null,
    });
    useAutomationStore.getState().pruneForGame("40-50-60");
    expect(useAutomationStore.getState().gameId).toBe("40-50-60");
  });
});
