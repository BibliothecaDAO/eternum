// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { configManager } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { expect, it } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { gameRegistryRow } from "../../../../../packages/core/src/test-support/game-registry";
import { GAME_FAMILIES } from "../../../../../config/source/common/native-preset-modes";
import type { GameType } from "../../../../../config/source/common/types";
import { useConfirmFor, useConfirmsLoss } from "./use-confirm-for";

it("opens a confirm for its target only, and closes it for good when the target changes", () => {
  let confirm: ReturnType<typeof useConfirmFor> | null = null;
  const Probe = ({ target }: { target: string }) => {
    confirm = useConfirmFor(target);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Probe target="site A" />));
  act(() => confirm!.ask());
  expect(confirm!.confirming).toBe(true);
  act(() => root.render(<Probe target="site B" />));
  expect(confirm!.confirming).toBe(false);
  act(() => root.render(<Probe target="site A" />));
  expect(confirm!.confirming).toBe(false);
  act(() => confirm!.ask());
  act(() => confirm!.close());
  expect(confirm!.confirming).toBe(false);
  act(() => root.unmount());
});

/** What the rule answers in a game of the given mode, read through a mounted component as a caller reads it. */
const asksFirst = (mode: GameType) => {
  configManager.setActiveGame(1);
  const store = new NativeFactStore();
  store.applyFacts([
    { model: "GameRegistry", key: "0x1", value: gameRegistryRow({ family: GAME_FAMILIES[mode] }) },
  ] as never);
  const host = document.createElement("div");
  const root = createRoot(host);
  const Probe = () => <p>{String(useConfirmsLoss())}</p>;
  act(() =>
    root.render(
      <GameProvider value={{ store } as never} account={{ address: "0x1" } as never}>
        <Probe />
      </GameProvider>,
    ),
  );
  const answer = host.textContent;
  act(() => root.unmount());
  return answer;
};

it("asks before a loss that cannot be undone only in Frontier; Blitz acts at once", () => {
  expect(asksFirst("frontier")).toBe("true");
  expect(asksFirst("blitz")).toBe("false");
});
