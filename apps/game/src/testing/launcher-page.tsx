import { aspects } from "@bibliothecadao/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cloneElement, type ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { BrowserRouter, MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { vi } from "vitest";

import { drawLayersAtTheirSize, giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { sheetsSteppedBack } from "@/testing/sheet-history";
import { OverOneGatesPage } from "@/launcher/gate/gates-page";
import * as launcherStanding from "@/launcher/standing";
import { setViewportWidth } from "@/shell/frame/test-viewport";
import { forwardLayers, gameLayers, launcherLayers } from "@/three/game-ui/game-layers";
import type { SeasonPlace } from "@/three/launcher/season";

const Where = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-where>{`${pathname}${search}${hash}`}</output>;
};

const standInLauncherLayers = (page: HTMLElement, width: number, height: number): (() => void) => {
  giveTestPageAnInterfaceSurface();
  drawLayersAtTheirSize(page);
  const leave = launcherLayers.standIn(page);
  launcherLayers.resize({ width, height });
  forwardLayers.bring(launcherLayers);
  return () => {
    leave();
    forwardLayers.bring(gameLayers);
  };
};

const openPages = new Set<() => Promise<void>>();

const feetAcross: SeasonPlace["feet"] = (_, { head, foot, left, right }) =>
  aspects.map(({ id }, index) => ({
    aspectId: id,
    x: left + ((index + 0.5) * (right - left)) / aspects.length,
    y: foot,
    top: head,
  }));

export const standWithNoLand = () => {
  vi.spyOn(launcherStanding, "prepareNeighbours").mockReturnValue();
  vi.spyOn(launcherStanding, "standMeadowBehindTheGate").mockResolvedValue();
  vi.spyOn(launcherStanding, "buildMeadowBehindTheGate").mockResolvedValue();
  vi.spyOn(launcherStanding, "showNothingBehindTheGate").mockResolvedValue();
  vi.spyOn(launcherStanding, "enterPlace").mockImplementation(async (name) => {
    const place = {
      signAt: () => [180, 300],
      tell: () => {},
      turnTo: () => {},
      wear: async () => {},
      dress: () => {},
      fly: () => {},
      look: () => {},
      light: () => {},
      faceFront: () => {},
      keepClear: () => {},
      standTowers: () => {},
      feet: feetAcross,
    } as unknown as launcherStanding.StandingPlace["place"];
    launcherStanding.useStandingPlace.setState({ wanted: name, standing: { name, place }, drawn: true, opened: true });
  });
};

interface LauncherPageOptions {
  at: string | { pathname: string; state: object };
  width?: number;
  height?: number;
  land?: boolean;
  ownHistory?: boolean;
  gates?: boolean;
}

export interface LauncherPage {
  page: HTMLElement;
  leave: () => Promise<void>;
  draw: () => Promise<void>;
}

export const openLauncherPage = async (
  places: Readonly<Record<string, ReactElement | null>>,
  {
    at,
    width = 1440,
    height = window.innerHeight,
    land = true,
    ownHistory = false,
    gates = false,
  }: LauncherPageOptions,
): Promise<LauncherPage> => {
  setViewportWidth(width);
  if (!land) standWithNoLand();
  const page = document.createElement("div");
  const react = document.createElement("div");
  page.append(react);
  document.body.append(page);
  const leaveLayers = standInLauncherLayers(page, width, height);
  const root = createRoot(react);
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const routes = () => (
    <Routes>
      <Route element={gates ? <OverOneGatesPage /> : <Outlet />}>
        {Object.entries(places).map(([path, place]) => (
          <Route key={path} path={path} element={place && cloneElement(place)} />
        ))}
        <Route path="*" element={<Where />} />
      </Route>
    </Routes>
  );
  const draw = () =>
    act(async () =>
      root.render(
        <QueryClientProvider client={queries}>
          {ownHistory ? (
            <BrowserRouter>{routes()}</BrowserRouter>
          ) : (
            <MemoryRouter initialEntries={[at]}>{routes()}</MemoryRouter>
          )}
        </QueryClientProvider>,
      ),
    );
  await draw();
  const leave = async () => {
    if (!openPages.delete(leave)) return;
    await act(async () => root.unmount());
    leaveLayers();
    page.remove();
    if (openPages.size === 0) await sheetsSteppedBack();
  };
  openPages.add(leave);
  return { page, leave, draw };
};

const overTheirFrames = (): string[] =>
  [...document.querySelectorAll<HTMLElement>("[data-over-frame]")].map(({ dataset }) => dataset.overFrame!);

export const leaveLauncherPages = async (): Promise<void> => {
  const over = overTheirFrames();
  for (const leave of [...openPages]) await leave();
  if (over.length > 0) throw new Error(`words or signs stand over their frame: ${over.join(" | ")}`);
};

const spokenBy = (button: Element): string => button.getAttribute("aria-label") ?? button.textContent ?? "";

export const buttonSaying = (page: Element, said: string): HTMLButtonElement | undefined =>
  [...page.querySelectorAll<HTMLButtonElement>("button, a, [role=tab]")].find((button) =>
    spokenBy(button).includes(said),
  );

export const press = (page: Element, said: string): Promise<void> =>
  act(async () => {
    const button = buttonSaying(page, said);
    if (!button)
      throw new Error(
        `no button says "${said}" among: ${[...page.querySelectorAll("button")].map(spokenBy).join(", ")}`,
      );
    button.click();
  });

const drawAsABrowserDoesBetweenListeners = () => flushSync(() => {});
export const pressEscape = async (): Promise<void> => {
  document.addEventListener("keydown", drawAsABrowserDoesBetweenListeners, { capture: true, once: true });
  await act(
    async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
};

export const dialogIn = (page: Element): HTMLElement | null =>
  page.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]');

export const waitingOn = (page: Element): (string | null)[] =>
  [...page.querySelectorAll('[role="status"]')].map((waiting) => waiting.getAttribute("aria-label"));

export const settled = (check: () => void): Promise<void> =>
  vi.waitFor(
    async () => {
      await act(async () => {});
      check();
    },
    { timeout: 4_000 },
  );
