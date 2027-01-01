import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { Route as rootRoute } from "./__root";

const PAGES = ["/", "/games/", "/games/$slug", "/blitz", "/eternum", "/account/", "/stats/revenue", "/eternum-stats"];

let finishLoading = () => {};
let slow = false;

/** The site's root over pages that load only when told to. Every router here shares it: the router keeps one tree per root. */
const routeTree = rootRoute.addChildren(
  PAGES.map((path) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path,
      loader: () => (slow ? new Promise<void>((resolve) => (finishLoading = resolve)) : undefined),
      // A page left is forgotten, so going back loads it again.
      gcTime: 0,
      component: () => <main data-page={path} />,
    }),
  ),
);

async function openAt(address: string) {
  const history = createMemoryHistory({ initialEntries: [address] });
  const router = createRouter({
    routeTree,
    history,
    context: { session: { address: "", chain: "", provider: "" }, queryClient: new QueryClient() },
  });
  await router.load();

  const render = () => renderToString(<RouterProvider router={router} />);
  const shown = () => {
    const html = render();
    return {
      page: /data-page="([^"]*)"/.exec(html)?.[1],
      siteShell: html.includes('<div class="site-shell '),
      accountMenu: html.includes('data-sidebar="sidebar"'),
      firstPaint: html.includes("classList.add('dark');") ? "dark" : "as chosen",
      scrolls: !html.includes('<body class="overflow-hidden"'),
    };
  };
  const topBar = () => {
    const html = render();
    return {
      sections: html.includes('aria-label="Section rail navigation"'),
      active: [...html.matchAll(/class="[^"]*realm-nav-link-active[^>]*>(\w+)</g)].map(([, name]) => name),
    };
  };
  /** Starts a move, and returns what is seen while the page loads and once it has. */
  const move = async <Seen,>(start: () => void, look: () => Seen) => {
    slow = true;
    start();
    const loading = router.load();
    await vi.waitFor(() => expect(router.state.pendingMatches?.at(-1)?.status).toBe("pending"));
    const during = look();
    slow = false;
    finishLoading();
    await loading;
    return { during, after: look() };
  };
  return { shown, topBar, move, history };
}

const onSite = (page: string) => ({ page, siteShell: true, accountMenu: false, firstPaint: "dark", scrolls: true });
const onPortal = (page: string) => ({
  page,
  siteShell: false,
  accountMenu: true,
  firstPaint: "as chosen",
  scrolls: false,
});

it("keeps the shell and the theme of the page on screen until the next one has loaded", async () => {
  const { shown, move, history } = await openAt("/games");
  expect(shown()).toEqual(onSite("/games/"));

  expect(await move(() => history.push("/account"), shown)).toEqual({
    during: onSite("/games/"),
    after: onPortal("/account/"),
  });
  expect(await move(() => history.push("/eternum"), shown)).toEqual({
    during: onPortal("/account/"),
    after: onSite("/eternum"),
  });
  expect(await move(() => history.back(), shown)).toEqual({ during: onSite("/eternum"), after: onPortal("/account/") });
  expect(await move(() => history.back(), shown)).toEqual({ during: onPortal("/account/"), after: onSite("/games/") });
  expect(await move(() => history.forward(), shown)).toEqual({
    during: onSite("/games/"),
    after: onPortal("/account/"),
  });
});

it("keeps the top bar of the page on screen until the next one has loaded", async () => {
  const { topBar, move, history } = await openAt("/");
  const home = { sections: true, active: ["Home"] };
  const games = { sections: false, active: ["Games"] };
  const noTopBar = { sections: false, active: [] };
  expect(topBar()).toEqual(home);

  expect(await move(() => history.push("/account"), topBar)).toEqual({ during: home, after: noTopBar });
  expect(await move(() => history.back(), topBar)).toEqual({ during: noTopBar, after: home });
  expect(await move(() => history.push("/games/realms-eternum"), topBar)).toEqual({ during: home, after: games });
  expect(await move(() => history.push("/account"), topBar)).toEqual({ during: games, after: noTopBar });
});

it("knows a page by its route, however its address is written", async () => {
  expect((await openAt("/GAMES")).shown()).toEqual(onSite("/games/"));
  expect((await openAt("/games/realms-eternum")).shown()).toEqual(onSite("/games/$slug"));
  expect((await openAt("/eternum-stats")).shown()).toEqual(onPortal("/eternum-stats"));
  expect((await openAt("/stats/revenue")).shown()).toEqual({
    page: "/stats/revenue",
    siteShell: false,
    accountMenu: false,
    firstPaint: "as chosen",
    scrolls: true,
  });
});
