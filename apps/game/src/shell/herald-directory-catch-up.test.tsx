import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const herald = vi.hoisted(() => ({ confirmedBlock: 8 as number | undefined, reads: 0 }));
vi.stubGlobal("fetch", async (input: string) => {
  if (!input.startsWith("/api/directory")) return new Response(null, { status: 401 });
  herald.reads += 1;
  return Response.json({
    shard: { url: "https://herald.test/", chainId: "0x1", games: [], confirmedBlock: herald.confirmedBlock },
  });
});

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useAwaitDirectoryBlock, useDirectory } from "./herald";

vi.spyOn(identityClient, "getSession").mockResolvedValue(null);

const page: { awaitBlock: (block: number) => void } = { awaitBlock: () => {} };
const Probe = () => {
  useDirectory();
  page.awaitBlock = useAwaitDirectoryBlock();
  return null;
};

const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

afterEach(() => {
  vi.useRealTimers();
});

const mount = async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null, settled: true });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  await pass(100);
  return () => act(async () => root.unmount());
};

it("reads the directory every second while an app action waits for its block, then every 15 s again", async () => {
  vi.useFakeTimers();
  herald.confirmedBlock = 8;
  const unmount = await mount();
  try {
    const first = herald.reads;
    expect(first).toBeGreaterThan(0);

    await act(async () => page.awaitBlock(10));
    await pass(3_100);
    expect(herald.reads - first).toBe(4);

    herald.confirmedBlock = 10;
    await pass(1_000);
    const caughtUp = herald.reads;
    await pass(14_000);
    expect(herald.reads).toBe(caughtUp);
    await pass(1_000);
    expect(herald.reads).toBe(caughtUp + 1);
  } finally {
    await unmount();
  }
});

it("stops reading every second after 15 s when the directory never holds the block, or names no block at all", async () => {
  vi.useFakeTimers();
  herald.confirmedBlock = 3;
  const unmount = await mount();
  try {
    await act(async () => page.awaitBlock(500_000));
    await pass(16_000);
    const windowEnded = herald.reads;
    await pass(14_000);
    expect(herald.reads - windowEnded).toBeLessThanOrEqual(1);

    herald.confirmedBlock = undefined;
    await act(async () => page.awaitBlock(500_000));
    const outage = herald.reads;
    await pass(14_000);
    expect(herald.reads - outage).toBeLessThanOrEqual(1);
  } finally {
    await unmount();
  }
});
