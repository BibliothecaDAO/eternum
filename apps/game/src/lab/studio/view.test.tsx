// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";

import type { StudioBridge } from "./bridge";
import { StudioLabView } from "./view";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("./world", () => ({
  mountStudio: async (_: HTMLElement, stage: { dispose(): void }) => {
    Object.assign(stage, {
      context: {
        camera: new PerspectiveCamera(),
        controls: { target: new Vector3(), enabled: true },
        terrain: {
          sampleSurface: () => ({ height: 0 }),
          sampleHeight: () => 0,
          present: vi.fn(),
          cancelShroudReveals: vi.fn(),
        },
      },
      pages: [{}],
    });
    return {
      world: {
        strike: vi.fn(),
        setClock: vi.fn(),
        setLight: vi.fn(),
        setWeather: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        advance: vi.fn(),
        capture: vi.fn(),
      },
      dispose: () => stage.dispose(),
    };
  },
}));

let root: Root;
let host: HTMLDivElement;
const studio = () => (window as Window & { __studio?: StudioBridge }).__studio;
const page = () => ({
  ready: host.querySelector("[data-ready]")?.getAttribute("data-ready"),
  take: host.querySelector("[data-take]")?.getAttribute("data-take"),
  status: host.querySelector("[role=status]")?.textContent,
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function openStudio() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/lab/studio"]}>
        <StudioLabView />
      </MemoryRouter>,
    ),
  );
}

it("frames the next take for the ratio picked, on the same world", async () => {
  await openStudio();
  const bridge = studio()!;
  await act(async () => void bridge.take("battle"));
  const wide = bridge.pose().distance;
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!.click());
  expect(host.querySelector("[data-frame]")?.getAttribute("data-frame")).toBe("portrait");
  await act(async () => void studio()!.take("battle"));
  expect(studio()).toBe(bridge);
  expect(studio()!.status().frame).toBe("portrait");
  expect(studio()!.pose().distance).toBeGreaterThan(wide);
});

it("settles a take silently when the page leaves mid-take, and takes its bridge with it", async () => {
  await openStudio();
  let take: Promise<void> | undefined;
  await act(async () => void (take = studio()!.take("explore")));
  await act(async () => root.unmount());
  await expect(take).resolves.toBeUndefined();
  expect(studio()).toBeUndefined();
  root = createRoot(host);
});
