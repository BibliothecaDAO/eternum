import { DefaultCatchBoundary } from "@/components/layout/default-catch-boundary";
import { NotFound } from "@/components/layout/not-found";
import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { routerWithQueryClient } from "@tanstack/react-router-with-query";
import { installTranslationResilience } from "translation-resilience";

import { routeTree } from "./routeTree.gen";

if (typeof document !== "undefined") installTranslationResilience();

export function getRouter() {
  const queryClient = new QueryClient();

  return routerWithQueryClient(
    createTanStackRouter({
      routeTree,
      context: {
        queryClient,
        session: {
          address: "0x123",
          chain: "mainnet",
          provider: "starknet",
        },
      },
      defaultPreload: "intent",
      defaultErrorComponent: DefaultCatchBoundary,
      defaultNotFoundComponent: () => <NotFound />,
      //scrollRestoration: true,
    }),
    queryClient,
  );
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
