import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { configManager } from "@bibliothecadao/eternum";
import { sheetsInHistory, sheetsSteppedBack } from "@/testing/sheet-history";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";
import { BootAddress } from "./boot-address";
import { MatchHistory } from "./match-history";
import { toggleMapHexView } from "@/three/utils/navigation";

const MATCH = "/g/0x1ab9/1";
const MAP = `${MATCH}/map?col=4&row=7`;

let root: Root;
let windowOpen = false;

const OpenWindow = () => {
  useSheetCloses(() => {
    windowOpen = false;
    draw();
  });
  return null;
};

const draw = () =>
  root.render(
    <>
      <MatchHistory isOpen />
      {windowOpen && <OpenWindow />}
    </>,
  );

const at = () => window.location.pathname;

const settled = () =>
  vi.waitFor(() => {
    const layers = Number(at().endsWith("/hex")) + Number(windowOpen);
    expect(sheetsInHistory()).toHaveLength(layers);
  });

const backTo = async (path: string) => {
  window.history.back();
  await vi.waitFor(() => expect(at()).toBe(path));
  await settled();
};

const backClosesTheWindowOn = async (path: string) => {
  window.history.back();
  await vi.waitFor(() => expect([windowOpen, at()]).toEqual([false, path]));
  await settled();
};

const changeView = async () => {
  act(toggleMapHexView);
  await settled();
};

const setWindow = async (open: boolean) => {
  windowOpen = open;
  act(draw);
  await settled();
};

const enterBy = async (href: string, from = "/play") => {
  window.history.pushState({}, "", from);
  window.history.pushState({}, "", href);
  root = createRoot(document.createElement("div"));
  act(draw);
  await settled();
};

beforeEach(() => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  windowOpen = false;
});

afterEach(async () => {
  act(() => root.unmount());
  await sheetsSteppedBack();
});

it("goes from the Map Home in one Back, whichever page the match was entered from", async () => {
  await enterBy(MAP, "/season");
  await backTo("/");
});

it("keeps the spectator link after reloading a stalled doorway and goes Home on the next Back", async () => {
  const watching = `${MAP}&spectate=true`;
  window.history.pushState({}, "", "/season");
  window.history.pushState({}, "", watching);
  window.history.pushState({ kitSheets: ["doorway"] }, "", watching);
  root = createRoot(document.createElement("div"));
  act(draw);
  await settled();
  expect(window.location.pathname + window.location.search).toBe(watching);
  await backTo("/");
  await backTo("/season");
});

it("goes from the Realm to the Map to Home after the view was changed six times and once more", async () => {
  await enterBy(MAP);
  for (let change = 0; change < 7; change++) await changeView();
  expect(at()).toBe(`${MATCH}/hex`);
  await backTo(`${MATCH}/map`);
  await backTo("/");
});

it("goes from the Map Home in one Back after the view was changed six times", async () => {
  await enterBy(MAP);
  for (let change = 0; change < 6; change++) await changeView();
  expect(at()).toBe(`${MATCH}/map`);
  await backTo("/");
});

it("goes up through the Map from a Realm entered by a link", async () => {
  await enterBy(`${MATCH}/hex?col=4&row=7`);
  await backTo(`${MATCH}/map`);
  await backTo("/");
});

it("closes an open window first, even one opened on the Map before the Realm", async () => {
  await enterBy(MAP);
  await setWindow(true);
  await changeView();
  await backClosesTheWindowOn(`${MATCH}/hex`);
  await backTo(`${MATCH}/map`);
  await backTo("/");
});

it("keeps a window open through a change of view back to the Map, and closes it before leaving", async () => {
  await enterBy(MAP);
  await changeView();
  await setWindow(true);
  await changeView();
  expect([windowOpen, at()]).toEqual([true, `${MATCH}/map`]);
  await backClosesTheWindowOn(`${MATCH}/map`);
  await backTo("/");
});

it("leaves no Back behind when a window opened on the Map is closed by hand in the Realm", async () => {
  await enterBy(MAP);
  await setWindow(true);
  await changeView();
  await setWindow(false);
  expect(at()).toBe(`${MATCH}/hex`);
  await backTo(`${MATCH}/map`);
  await backTo("/");
});

const REALM = `${MATCH}/hex?col=4&row=7`;

const reloadOnTheRealm = async (layersLeft: string[]) => {
  window.history.pushState({}, "", "/");
  window.history.pushState({ pageBehind: true }, "", MAP);
  layersLeft.forEach((_, layer) =>
    window.history.pushState({ pageBehind: true, kitSheets: layersLeft.slice(0, layer + 1) }, "", REALM),
  );
  root = createRoot(document.createElement("div"));
  const boot = (address: string | null) =>
    act(() =>
      root.render(
        <BrowserRouter>
          {address && <BootAddress to={address} />}
          <MatchHistory isOpen={address === null} />
        </BrowserRouter>,
      ),
    );
  boot(`${MAP}&boot=map-first&resumeScene=hex`);
  boot(REALM);
  boot(null);
  await settled();
};

it("never shows the page an address it has left while a menu and the Realm close in one press", async () => {
  const read: string[] = [];
  const reader = () => read.push(at());
  window.addEventListener("popstate", reader);
  await enterBy(MAP);
  await changeView();
  await setWindow(true);
  windowOpen = false;
  act(() => {
    toggleMapHexView();
    draw();
  });
  await vi.waitFor(() => expect(read).toHaveLength(2));
  await settled();
  window.removeEventListener("popstate", reader);
  expect(read).toEqual([`${MATCH}/map`, `${MATCH}/map`]);
  await backTo("/");
});

it("holds Home behind the match once when the page is loaded again on the Realm", async () => {
  await reloadOnTheRealm(["realm"]);
  expect(at()).toBe(`${MATCH}/hex`);
  await backTo(`${MATCH}/map`);
  const entries = window.history.length;
  await backTo("/");
  expect(window.history.length).toBe(entries);
  expect(window.history.state).toEqual({});
});

it("leaves no Back behind for a window that was open when the page was loaded again", async () => {
  await reloadOnTheRealm(["realm", "a window of the page before"]);
  await backTo(`${MATCH}/map`);
  await backTo("/");
});
