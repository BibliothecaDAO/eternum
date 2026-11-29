import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const herald = vi.hoisted(() => ({ confirmedBlock: 8, reads: 0 }));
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

it("reads the directory every second while an app action waits for its block, then every 15 s again", async () => {
  vi.useFakeTimers();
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
  try {
    await pass(100);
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
    await act(async () => root.unmount());
  }
});
