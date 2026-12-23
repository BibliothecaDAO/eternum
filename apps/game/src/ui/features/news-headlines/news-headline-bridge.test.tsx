// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { GameProvider } from "@/hooks/context/game-context";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { disposeGameSyncSession } from "@/sync/active-game-client";
import { readFactView, seasonClockView } from "@/sync/fact-views";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";

import { HEADLINE_DISPLAY_MS } from "./headline-types";
import { NewsHeadlineBridge } from "./news-headline-bridge";
import { words } from "@/ui/design-system/kit/words";

afterEach(() => {
  vi.useRealTimers();
  disposeGameSyncSession();
});

it("announces the game's start as it begins, with nothing to press, and lets it go by itself", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const store = installLabGame("blitz", false);
  const startAt = readFactView(store, seasonClockView).gameStartMainAt!;
  const clockAt = (seconds: number) => act(() => useBlockTimestampStore.setState({ currentBlockTimestamp: seconds }));
  clockAt(startAt - 10);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  standGameInterfaceInTestPage();
  const news = () =>
    [...document.querySelectorAll('[role="status"]')].find((card) =>
      card.textContent?.includes(words.headline.gameBegun),
    ) ?? null;
  try {
    await act(async () =>
      root.render(
        <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
          <NewsHeadlineBridge />
        </GameProvider>,
      ),
    );
    expect(news()).toBeNull();

    clockAt(startAt + 1);
    expect(news()).not.toBeNull();
    // News is read, never pressed: no close, no link, nothing the player must dismiss to play on.
    expect(news()?.querySelector("button, a[href]")).toBeNull();

    await act(async () => vi.advanceTimersByTime(HEADLINE_DISPLAY_MS));
    vi.useRealTimers();
    await vi.waitFor(() => expect(news()).toBeNull());
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
