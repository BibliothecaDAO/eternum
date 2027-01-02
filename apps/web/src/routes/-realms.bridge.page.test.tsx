import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { Route as rootRoute } from "./__root";
import { Route as bridgeRoute } from "./realms.bridge";

const wallets = vi.hoisted(() => {
  // The page's server functions name a database, which this test never asks.
  vi.stubEnv("DATABASE_URL", "postgres://none");
  return { ethereum: false, starknet: false };
});
vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  useAccount: () => ({ address: wallets.ethereum ? "0x1" : undefined }),
}));
vi.mock("@starknet-start/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@starknet-start/react")>()),
  useAccount: () => ({ address: wallets.starknet ? "0x2" : undefined, isConnected: wallets.starknet }),
}));

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/realms/bridge",
    component: bridgeRoute.options.component,
  }),
]);

/** What the bridge's right column asks for, under the Ethereum wallet's own row. */
async function bridgePanel(connected: typeof wallets) {
  Object.assign(wallets, connected);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/realms/bridge"] }),
    context: { session: { address: "", chain: "", provider: "" }, queryClient: new QueryClient() },
  });
  await router.load();
  const html = renderToString(<RouterProvider router={router} />);
  return {
    ethereumButtons: html.match(/<appkit-button/g)?.length,
    asks: [
      "Connect your Ethereum wallet above to bridge",
      "Connect Starknet To Bridge",
      "Approve Bridge",
      "Checking Starknet account...",
    ].filter((words) => html.includes(words)),
  };
}

it.each([
  ["no wallet", { ethereum: false, starknet: false }, "Connect your Ethereum wallet above to bridge"],
  ["Starknet only", { ethereum: false, starknet: true }, "Connect your Ethereum wallet above to bridge"],
  ["Ethereum only", { ethereum: true, starknet: false }, "Connect Starknet To Bridge"],
  ["both wallets", { ethereum: true, starknet: true }, "Checking Starknet account..."],
])("has one button for the Ethereum wallet and says what to do next: %s", async (_state, connected, next) => {
  expect(await bridgePanel(connected)).toEqual({ ethereumButtons: 1, asks: [next] });
});
