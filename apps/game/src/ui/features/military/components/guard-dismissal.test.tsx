// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import { setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import rowFixture from "../../../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { CANCEL, GUARD_WORDS } from "@/ui/design-system/kit/words";
import { GuardDismissal } from "./guard-dismissal";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { gameRegistryRow } from "../../../../../../../packages/core/src/test-support/game-registry";
import { GAME_FAMILIES } from "../../../../../../../config/source/common/native-preset-modes";
import type { GameType } from "../../../../../../../config/source/common/types";

afterEach(() => setBlockTimestampSource(null));

/** The fixture realm with one guard slot holding 300 knights, its Dismiss guard control mounted in the given game. */
const mount = (mode: GameType) => {
  const { store, row } = frontierDay();
  store.applyFacts([
    { model: "GameRegistry", key: "0x3", value: gameRegistryRow({ family: GAME_FAMILIES[mode] }) },
    { model: "Structure", key: "0x7", value: { ...row, base: { ...row.base, troop_max_guard_count: 1 } } },
    {
      model: "Guard",
      key: "0x9a0",
      value: {
        game_id: 1,
        structure_id: 7,
        slot: 0,
        troops: { ...rowFixture.expected.value.troops, count: String(300n * RESOURCE_PRECISION_BIGINT) },
        destroyed_tick: 0,
        oaths: 0,
      },
    },
  ] as never);
  const guard_delete = vi.fn(async () => {});
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls: { guard_delete } } as unknown as GameClientSetup}
        account={{ address: "0x111" } as never}
      >
        <GuardDismissal structureId={7} slot={0} disabled={false} onDismissed={() => {}} />
      </GameProvider>,
    ),
  );
  const press = (text: string) =>
    act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === text)!.click());
  return {
    guard_delete,
    press,
    dialog: () => host.querySelector('[role="alertdialog"]'),
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
};

describe("dismissing a guard", () => {
  it("acts at once in Blitz, where time is of the essence", async () => {
    const view = mount("blitz");
    await view.press(GUARD_WORDS.remove);
    expect(view.dialog()).toBeNull();
    expect(view.guard_delete).toHaveBeenCalledWith(expect.objectContaining({ for_structure_id: 7, slot: 0 }));
    view.unmount();
  });

  it("asks first in Frontier, where its troops are lost for good", async () => {
    const view = mount("frontier");
    await view.press(GUARD_WORDS.remove);
    expect(view.guard_delete).not.toHaveBeenCalled();
    expect(view.dialog()?.getAttribute("aria-label")).toBe(GUARD_WORDS.confirmRemove(1));
    expect(document.activeElement).toBe(view.dialog()?.querySelector("button:first-child"));
    expect(document.activeElement?.textContent).toBe(CANCEL);
    await view.press(GUARD_WORDS.remove);
    expect(view.guard_delete).toHaveBeenCalledWith(expect.objectContaining({ for_structure_id: 7, slot: 0 }));
    view.unmount();
  });
});
