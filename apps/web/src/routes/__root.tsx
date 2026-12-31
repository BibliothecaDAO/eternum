/// <reference types="vite/client" />
import { lazy, Suspense } from "react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Header } from "@/components/layout/header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { firstPaintScript, isSiteRoute } from "@/lib/theme";
import { ThemeProvider } from "@/providers/theme";
import { SiteShell } from "@/site/site-shell";
import siteCss from "@/site/styles.css?url";
import appCss from "@/styles.css?url";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  ScriptOnce,
  Scripts,
  rootRouteId,
  useRouterState,
} from "@tanstack/react-router";

import type { FileRoutesById } from "@/routeTree.gen";
import type { QueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { StarknetProvider } from "@/providers/starknet";
import { seo } from "@/utils/seo";
import { AppKitProvider } from "@/providers/ethereum";

const TanStackRouterDevtools = import.meta.env.DEV
  ? lazy(() =>
      import("@tanstack/react-router-devtools").then((mod) => ({
        default: mod.TanStackRouterDevtools,
      })),
    )
  : null;
const ReactQueryDevtools = import.meta.env.DEV
  ? lazy(() =>
      import("@tanstack/react-query-devtools").then((mod) => ({
        default: mod.ReactQueryDevtools,
      })),
    )
  : null;

const STATS_ROUTES: Array<keyof FileRoutesById> = [
  "/stats/",
  "/stats/revenue",
  "/stats/season-pass",
  "/stats/rewards/",
  "/stats/rewards/$tab",
];

export interface RouterAppContext {
  session: {
    address: string;
    chain: string;
    provider: string;
  };
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      ...seo({
        title: "Realms World - Onchain Games Powered by $LORDS",
        description: "Explore onchain games powered by $LORDS in the Realms ecosystem.",
      }),
    ],
    links: [
      { rel: "stylesheet", href: siteCss },
      { rel: "stylesheet", href: appCss },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/apple-touch-icon.png",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "32x32",
        href: "/favicon-32x32.png",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "16x16",
        href: "/favicon-16x16.png",
      },
      {
        rel: "icon",
        href: "/favicon.ico",
        sizes: "32x32",
      },
      {
        rel: "icon",
        type: "image/svg+xml",
        href: "/icon.svg",
      },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  component: RootComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // The page on screen. The router's location already names the next page while that one loads.
  const routeId = useRouterState({ select: ({ matches }) => matches.at(-1)?.routeId ?? rootRouteId });
  const isSite = isSiteRoute(routeId);
  const isStatsRoute = STATS_ROUTES.some((statsRoute) => statsRoute === routeId);

  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className={isSite || isStatsRoute ? "" : "overflow-hidden"}>
        <ScriptOnce>{firstPaintScript(routeId)}</ScriptOnce>
        <ThemeProvider routeId={routeId}>
          <StarknetProvider>
            <AppKitProvider queryClient={queryClient}>
              {isSite ? <SiteShell /> : isStatsRoute ? <Outlet /> : <PortalShell />}
            </AppKitProvider>
          </StarknetProvider>
        </ThemeProvider>
        {import.meta.env.DEV && (
          <Suspense fallback={null}>
            {TanStackRouterDevtools && <TanStackRouterDevtools position="bottom-left" />}
            {ReactQueryDevtools && <ReactQueryDevtools position="bottom" buttonPosition="bottom-right" />}
          </Suspense>
        )}
        <Scripts />
      </body>
    </html>
  );
}

function PortalShell() {
  return (
    <div className="flex h-screen flex-col [--header-height:calc(--spacing(14))]">
      <SidebarProvider className="flex h-full flex-col">
        <Header />
        <div className="flex min-h-0 flex-1">
          <AppSidebar />
          <SidebarInset className="min-h-auto overflow-auto">
            <Outlet />
          </SidebarInset>
        </div>
        <Toaster />
      </SidebarProvider>
    </div>
  );
}
