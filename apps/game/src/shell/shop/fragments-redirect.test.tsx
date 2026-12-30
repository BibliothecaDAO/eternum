import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Routes, useLocation } from "react-router-dom";
import { expect, it } from "vitest";

import { appRoutes } from "@/app";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { standWithNoLand } from "@/testing/launcher-page";

import { FRAGMENTS_PATH } from "./fragments-route";

it("sends the old Fragments address to the shop's, its query kept", async () => {
  standWithNoLand();
  standGameInterfaceInTestPage();
  let seen = "";
  const Probe = () => {
    const { pathname, search } = useLocation();
    seen = pathname + search;
    return null;
  };
  const query = "?chain=0x1&game=1&next=%2Fg%2F0x1%2F1";
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[`/shop/fragments${query}`]}>
          <Probe />
          <Routes>{appRoutes()}</Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  expect(seen).toBe(FRAGMENTS_PATH + query);
  await act(async () => root.unmount());
  container.remove();
});
