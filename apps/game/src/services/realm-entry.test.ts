import { message } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, expect, it, vi } from "vitest";

import { API_READ_TIMEOUT_MS } from "@/runtime/app-api";
import { readHeldRealms, registerHomeSource } from "./realm-entry";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The relay's held-Realms answer, as the relay of that generation sends it. */
const relayAnswers = (body: unknown) => vi.stubGlobal("fetch", async () => Response.json(body));

it("reads each held Realm with its map from a relay that sends them, as today's relay does", async () => {
  relayAnswers({
    realms: [3, 251],
    held: [
      { realmId: 3, map: "https://index.test/3.svg" },
      { realmId: 251, map: null },
    ],
  });
  expect(await readHeldRealms()).toEqual([
    { realmId: 3, map: "https://index.test/3.svg" },
    { realmId: 251, map: null },
  ]);
});

it("reads a relay from before the maps (numbers only) as Realms without a map, so a client deployed first still works", async () => {
  relayAnswers({ realms: [3, 251] });
  expect(await readHeldRealms()).toEqual([
    { realmId: 3, map: null },
    { realmId: 251, map: null },
  ]);
});

it("asks again rather than reading an unavailable answer as no Realm", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "realm_holdings_unavailable" }, { status: 503 }));
  await expect(readHeldRealms()).rejects.toThrow("held_realms_unavailable");
});

it("gives up on a relay that never answers", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.stubGlobal(
    "fetch",
    (_url: string, { signal }: RequestInit) =>
      new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason))),
  );
  const read = expect(readHeldRealms()).rejects.toMatchObject({ name: "TimeoutError" });
  await vi.advanceTimersByTimeAsync(API_READ_TIMEOUT_MS);
  await read;
});

it("distinguishes settlement_not_open from settlement_closed when registering a home source", async () => {
  const game = { chainId: "0x1", gameId: 3 };
  vi.stubGlobal("fetch", async () => Response.json({ error: "settlement_not_open" }, { status: 409 }));
  await expect(registerHomeSource(game, 4786)).rejects.toThrow(words.homeStep.settlementNotOpen);

  vi.stubGlobal("fetch", async () => Response.json({ error: "settlement_closed" }, { status: 409 }));
  await expect(registerHomeSource(game, 4786)).rejects.toThrow(message("notice.registrationClosed"));
});
