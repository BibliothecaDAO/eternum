import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configManager, type FragmentSpendCommand } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { FRAGMENT_SPEND_COMMANDS } from "@bibliothecadao/types";
import { GameProvider } from "@/hooks/context/game-context";
import { transferArmies } from "../army/transfer-fixture";
import { useFragmentCommandEnabled, useFragmentsHeld, useFragmentsSold } from "./fragments";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";

const PLAYER = "0x111";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

type ProbeResult = {
  held: number | null;
  sold: boolean;
  commands: Record<FragmentSpendCommand, boolean>;
};

const CommandProbe = ({
  command,
  onRead,
}: {
  command: FragmentSpendCommand;
  onRead: (command: FragmentSpendCommand, enabled: boolean) => void;
}) => {
  onRead(command, useFragmentCommandEnabled(command));
  return null;
};

const readHooks = (store: NativeFactStore): ProbeResult => {
  let latestHeld: number | null = null;
  let latestSold = false;
  const commands = {} as Record<FragmentSpendCommand, boolean>;
  const Probe = () => {
    latestHeld = useFragmentsHeld();
    latestSold = useFragmentsSold();
    return (
      <>
        {FRAGMENT_SPEND_COMMANDS.map((command) => (
          <CommandProbe
            key={command}
            command={command}
            onRead={(name, enabled) => {
              commands[name] = enabled;
            }}
          />
        ))}
      </>
    );
  };
  act(() =>
    root.render(
      <GameProvider value={{ store } as never} account={{ address: PLAYER, account: { address: PLAYER } } as never}>
        <Probe />
      </GameProvider>,
    ),
  );
  return { held: latestHeld, sold: latestSold, commands };
};

const storeWith = (facts: object[], selling: boolean | readonly FragmentSpendCommand[] | "no-release" = true) => {
  const store = transferArmies();
  if (selling === "no-release") {
    const release = store.get("GameRelease", { game_id: 1 });
    store.applyFacts([
      ...(release ? [{ model: "GameRelease", key: store.wireKeyOf("GameRelease", release)!, value: null }] : []),
      ...facts,
    ] as never);
    return store;
  }
  store.applyFacts([...facts, ...sellingFragments(store, selling)] as never);
  return store;
};

describe("useFragmentsHeld", () => {
  it("returns positive held Fragments even when fragment spends are disabled, without enabling any spend command", () => {
    const result = readHooks(
      storeWith([{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "15" } }], false),
    );
    expect(result.held).toBe(15);
    expect(result.sold).toBe(false);
    for (const command of FRAGMENT_SPEND_COMMANDS) {
      expect(result.commands[command], command).toBe(false);
    }
  });

  it("hides zero and absent balances when fragment spends are disabled", () => {
    expect(
      readHooks(
        storeWith([{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "0" } }], false),
      ).held,
    ).toBeNull();
    expect(readHooks(storeWith([], false)).held).toBeNull();
  });

  it("keeps positive held Fragments visible even when GameRelease is missing", () => {
    const withBalance = readHooks(
      storeWith(
        [{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "15" } }],
        "no-release",
      ),
    );
    expect(withBalance.held).toBe(15);
    expect(withBalance.sold).toBe(false);
    expect(readHooks(storeWith([], "no-release")).held).toBeNull();
  });

  it("preserves exact open-shop semantics for positive, known-zero, and unknown balances", () => {
    expect(
      readHooks(
        storeWith([{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "15" } }], true),
      ).held,
    ).toBe(15);
    expect(readHooks(storeWith([], true)).held).toBe(0);

    const incomplete = new NativeFactStore();
    incomplete.applyFacts(sellingFragments(transferArmies(), true) as never);
    expect(readHooks(incomplete).held).toBeNull();

    const incompleteClosedWithBalance = new NativeFactStore();
    incompleteClosedWithBalance.applyFacts([
      ...sellingFragments(transferArmies(), false),
      { model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "15" } },
    ] as never);
    expect(readHooks(incompleteClosedWithBalance).held).toBe(15);
  });
});
