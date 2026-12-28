import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { markWorldInteractive } from "@/game-entry/world-interactive";
import { LabApp } from "./lab-app";

vi.mock("@/game-entry/world-interactive", () => ({ markWorldInteractive: vi.fn() }));
const lifecycle = vi.hoisted(() => ({ active: new Set<string>(), disposed: [] as string[] }));
function Tool({ name }: { name: string }) {
  const location = useLocation();
  useEffect(() => {
    lifecycle.active.add(name);
    return () => {
      lifecycle.active.delete(name);
      lifecycle.disposed.push(name);
    };
  }, [name]);
  return <canvas aria-label={name} data-address={`${location.pathname}${location.search}`} />;
}
vi.mock("./motion/motion-view", () => ({ MotionView: () => <Tool name="motion" /> }));
vi.mock("./biomes/biomes-lab-view", () => ({ BiomesLabView: () => <Tool name="biomes" /> }));
vi.mock("./day-end/view", () => ({ DayEndLabView: () => <Tool name="day-end" /> }));
vi.mock("./three-kit/view", () => ({
  AppKitView: () => <Tool name="three-kit-app" />,
  MatchKitView: () => <Tool name="three-kit-match" />,
}));
vi.mock("./studio/view", () => ({ StudioLabView: () => <Tool name="studio" /> }));
vi.mock("../shell/lab/app-lab", () => ({ AppLabView: () => <Tool name="app" /> }));
vi.mock("./game/game-lab-view", () => ({ GameLabView: () => <Tool name="game" /> }));
// The HUD room as the owner uses it here: its comparison, and the link that opens the shown HUD alone.
vi.mock("./hud/view", () => ({
  HudRoomView: () => (
    <>
      <Tool name="hud" />
      <Link to="/lab/kit/unified/frontier">open alone</Link>
    </>
  ),
}));
vi.mock("../ui/features/debug/kit-lab/style-sheet-lab", () => ({
  StyleSheetLab: () => <Tool name="kit-style-sheet" />,
}));
vi.mock("../ui/features/debug/kit-lab/tokens-lab", () => ({ TokensLab: () => <Tool name="kit-tokens" /> }));
vi.mock("../ui/features/debug/kit-lab/icon-lab", () => ({ IconLab: () => <Tool name="kit-icon" /> }));
vi.mock("../ui/features/debug/kit-lab/resource-icons-lab", () => ({
  ResourceIconsLab: () => <Tool name="kit-resource-icons" />,
}));
vi.mock("../ui/features/debug/kit-lab/reward-chests-lab", () => ({
  RewardChestsLab: () => <Tool name="kit-reward-chests" />,
}));
vi.mock("../ui/features/debug/kit-lab/beast-icons-lab", () => ({
  BeastIconsLab: () => <Tool name="kit-beast-icons" />,
}));
vi.mock("../ui/features/debug/kit-lab/words-lab", () => ({ WordsLab: () => <Tool name="kit-words" /> }));
vi.mock("../ui/features/debug/kit-lab/hud-lab", () => ({ HudLab: () => <Tool name="kit-hud" /> }));
vi.mock("../ui/features/debug/kit-lab/unified-hud-lab", () => ({
  UnifiedHudLab: () => <Tool name="kit-unified-hud" />,
}));
vi.mock("../ui/features/debug/kit-lab/panels-lab", () => ({ PanelsLab: () => <Tool name="kit-panels" /> }));
vi.mock("../ui/features/debug/kit-lab/guidance-lab", () => ({ GuidanceLab: () => <Tool name="kit-guidance" /> }));
vi.mock("../ui/features/debug/kit-lab/blitz-build-lab", () => ({
  BlitzBuildLab: () => <Tool name="kit-blitz-build" />,
}));
vi.mock("../ui/features/debug/kit-lab/windows-lab", () => ({ WindowsLab: () => <Tool name="kit-windows" /> }));
vi.mock("../ui/features/debug/kit-lab/area-d-lab", () => ({ AreaDLab: () => <Tool name="kit-area-d" /> }));
vi.mock("../ui/features/debug/kit-lab/deploy-lab", () => ({ DeployLab: () => <Tool name="kit-deploy" /> }));

let root: Root;
let container: HTMLDivElement;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  lifecycle.active.clear();
  lifecycle.disposed.length = 0;
});
async function settle() {
  await act(async () => {
    await vi.dynamicImportSettled();
  });
}
async function findTool(name: string) {
  await settle();
  const canvas = container.querySelector(`canvas[aria-label="${name}"]`);
  expect(canvas, name).not.toBeNull();
  return canvas!;
}
const address = () => container.querySelector("canvas")?.getAttribute("data-address");
const current = (nav: string) => container.querySelector(`nav[aria-label="${nav}"] [aria-current="page"]`)?.textContent;
async function press(within: string, name: string) {
  const control = [...container.querySelectorAll<HTMLElement>(`[aria-label="${within}"] > *`)].find(
    (each) => each.textContent === name,
  );
  expect(control, `${within} → ${name}`).toBeDefined();
  await act(async () => control!.click());
  await settle();
}

async function openLab(at: string) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/lab/*" element={<LabApp />} />
          <Route path="/" element={<p>Home</p>} />
        </Routes>
      </MemoryRouter>,
    ),
  );
}

it.each([
  ["/lab/game?scenario=from-home", "game", 0],
  ["/lab/game?scenario=fight", "game", 0],
  ["/lab/biomes", "biomes", 1],
] as const)("leaves match readiness to the game handoff for %s", async (path, tool, marks) => {
  vi.mocked(markWorldInteractive).mockClear();
  await openLab(path);
  await findTool(tool);
  expect(markWorldInteractive).toHaveBeenCalledTimes(marks);
});
it.each([
  ["/lab/kit", "kit-style-sheet", "Kit", "HUD sheet"],
  ["/lab/kit/tokens", "kit-tokens", "Kit", "HUD sheet"],
  ["/lab/kit/reward-chests", "kit-reward-chests", "Kit", "Icons"],
  ["/lab/kit/beast-icons", "kit-beast-icons", "Kit", "Icons"],
  ["/lab/hud?mode=blitz&show=view:blitz", "hud", "HUD", "In game"],
  ["/lab/kit/hud/selected", "kit-hud", "HUD", "In game"],
  ["/lab/kit/unified/blitz-attack", "kit-unified-hud", "HUD", "In game"],
  ["/lab/kit/windows/settings", "kit-windows", "HUD", "In game"],
  ["/lab/app/home/profile", "app", "HUD", "App pages"],
  ["/lab/day-end?case=late-block", "day-end", "Game", "Day end"],
  ["/lab/motion?subject=troll&clip=attack_2", "motion", "Art", "Motion"],
  ["/lab/studio?take=battle&frame=portrait", "studio", "Studio", "Set"],
])("opens %s through the common bootstrap, in its room and page", async (at, name, room, page) => {
  await openLab(at);
  expect((await findTool(name)).getAttribute("data-address")).toBe(at);
  expect(document.documentElement.dataset.bootState).toBe("app-ready");
  expect(lifecycle.active).toEqual(new Set([name]));
  expect(current("Rooms")).toBe(room);
  expect(current("Pages")).toBe(page);
});

it("opens a page that draws Frontier on Frontier, and its Game switch opens it again in the other game", async () => {
  await openLab("/lab/kit");
  await press("Rooms", "HUD");
  expect(address()).toBe("/lab/hud?mode=frontier");
  await press("Game", "Blitz");
  expect(address()).toBe("/lab/hud?mode=blitz");
  expect(lifecycle.disposed).toContain("hud");
  expect(lifecycle.active).toEqual(new Set(["hud"]));
});

it("disposes the old page, restores where it was left on return, and releases the viewport on exit", async () => {
  await openLab("/lab/biomes?layer=3&rendererMode=webgpu-force-webgl");
  await findTool("biomes");
  await press("Pages", "Motion");
  await findTool("motion");
  expect(lifecycle.disposed).toContain("biomes");
  expect(lifecycle.active).toEqual(new Set(["motion"]));
  await press("Pages", "Biomes");
  expect(address()).toBe("/lab/biomes?layer=3&rendererMode=webgpu-force-webgl");
  await act(async () => {
    container.querySelector<HTMLAnchorElement>('a[aria-label="Exit lab to home"]')!.click();
  });
  expect(container.textContent).toBe("Home");
  expect(lifecycle.active.size).toBe(0);
  expect(document.documentElement.classList.contains("scene-viewport")).toBe(false);
});
