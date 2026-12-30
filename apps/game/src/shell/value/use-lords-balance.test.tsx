import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ fail: false, hang: false, held: 9n * 10n ** 17n, reads: 0 }));

vi.mock("@/runtime/l2-rpc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => ({
    callContract: async () => {
      rpc.reads += 1;
      if (rpc.fail) throw new Error("RPC 429");
      return rpc.hang ? new Promise<string[]>(() => undefined) : [String(rpc.held), "0"];
    },
  }),
}));

const { L2_LORDS } = await import("@/runtime/l2-rpc");
const { invalidateWalletBalances } = await import("./token-balance");
const { useLordsBalance } = await import("./use-lords-balance");

const seen: string[] = [];
const Reading = ({ owner }: { owner: string | null }) => {
  seen.push(String(useLordsBalance(owner).reading));
  return null;
};

const read = async (owner: string | null) => {
  seen.length = 0;
  const host = document.createElement("div");
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Reading owner={owner} />
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(seen.at(-1)).not.toBe("reading"));
  act(() => root.unmount());
  return seen.at(-1);
};

afterEach(() => {
  rpc.fail = false;
  rpc.hang = false;
  rpc.reads = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("returns null when there is no owner instead of spinning forever, and reads the amount once an owner answers", async () => {
  expect(await read(null)).toBe("null");
  expect(await read("0x7")).toBe(String(rpc.held));
});

it("says the read failed, and logs it, when the node does not answer", async () => {
  rpc.fail = true;
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await read("0x7")).toBe("failed");
  expect(logged).toHaveBeenCalledWith("token_balance_read_failed", L2_LORDS, expect.any(Error));
});

it("reads the amount once while it is shown, and again after a payment", async () => {
  vi.useFakeTimers();
  seen.length = 0;
  const root = createRoot(document.createElement("div"));
  const client = new QueryClient();
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Reading owner="0x7" />
      </QueryClientProvider>,
    ),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10 * 60_000);
  });
  expect(seen.at(-1)).toBe(String(rpc.held));
  expect(rpc.reads).toBe(1);
  await act(async () => {
    await invalidateWalletBalances(client);
  });
  expect(rpc.reads).toBe(2);
  act(() => root.unmount());
});

it("reads a failed amount again until the node answers, then stops", async () => {
  vi.useFakeTimers();
  rpc.fail = true;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  seen.length = 0;
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Reading owner="0x7" />
      </QueryClientProvider>,
    ),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1_000);
  });
  expect(seen.at(-1)).toBe("failed");
  rpc.fail = false;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10 * 60_000);
  });
  expect(seen.at(-1)).toBe(String(rpc.held));
  expect(rpc.reads).toBe(2);
  act(() => root.unmount());
});

it("fails a read that never answers, instead of reading forever", async () => {
  vi.useFakeTimers();
  rpc.hang = true;
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  seen.length = 0;
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: 1 } } })}>
        <Reading owner="0x7" />
      </QueryClientProvider>,
    ),
  );
  expect(seen.at(-1)).toBe("reading");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(40_000);
  });
  expect(seen.at(-1)).toBe("failed");
  expect(logged).toHaveBeenCalledWith("token_balance_read_failed", L2_LORDS, expect.any(Error));
  act(() => root.unmount());
});
