import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { STARKNET_WALLETS } from "@/ui/modules/identity/starknet-wallets";

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

const IOS_APP_USER_AGENT = `${navigator.userAgent} RealmsApp/ios`;

/** The wallets the provider offers in this app, as the one surface with connectors (wallet-actions.tsx) lists them. */
const connectorsIn = async (userAgent: string) => {
  vi.resetModules();
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  const { StarknetProvider } = await import("./starknet-provider");
  const { useConnect } = await import("@starknet-react/core");
  const { useQueryClient } = await import("@tanstack/react-query");
  const { appQueryClient } = await import("@/runtime/query-client");
  const seen: string[][] = [];
  const Listed = () => {
    expect(useQueryClient()).toBe(appQueryClient);
    seen.push(useConnect().connectors.map((connector) => connector.id));
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <StarknetProvider>
        <Listed />
      </StarknetProvider>,
    ),
  );
  await act(async () => root.unmount());
  return seen.at(-1);
};

it("offers every wallet a player links on the web, one connector for each wallet of the table", async () => {
  expect(await connectorsIn(navigator.userAgent)).toEqual(STARKNET_WALLETS.map(({ id }) => id));
});

it("offers no wallet inside the iOS app, so none is listed or prompted there", async () => {
  expect(await connectorsIn(IOS_APP_USER_AGENT)).toEqual([]);
});
