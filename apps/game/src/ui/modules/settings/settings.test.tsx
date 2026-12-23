import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { LabGame } from "@/testing/frontier/lab-game";
import { words } from "@/ui/design-system/kit/words";
import { pageNavigation } from "@/utils/page-navigation";

import { SettingsPanel } from "./settings";

const host = document.createElement("div");
const root = createRoot(host);

afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
});

it("leaves the game for home without loading the page again", async () => {
  const open = vi.spyOn(pageNavigation, "open").mockImplementation(() => {});
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/g/0x1ab9/1/map"]}>
        <QueryClientProvider client={new QueryClient()}>
          <Routes>
            <Route path="/" element={<output>home</output>} />
            <Route path="/g/*" element={<LabGame mode="frontier">{() => <SettingsPanel />}</LabGame>} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
  const leave = [...host.querySelectorAll("button")].find(
    ({ textContent }) => textContent === words.settings.leaveGame,
  );
  await act(async () => leave!.click());
  expect(host.querySelector("output")?.textContent).toBe("home");
  expect(open).not.toHaveBeenCalled();
});
