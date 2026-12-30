// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { HudPage } from "@/ui/design-system/kit/hud-elements";
import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import type { SceneManager } from "../scene-manager";
import { SceneName } from "../types";
import { resolveWorldmapCameraPitchRadians, WORLDMAP_CAMERA_ZOOM } from "../scenes/worldmap-camera-view-profile";
import { WorldmapZoomCoordinator } from "../scenes/worldmap-zoom/worldmap-zoom-coordinator";
import { InputManager } from "./input-manager";
import { TouchCameraNavigation } from "./touch-camera-navigation";

const cleanups: Array<() => void> = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function createMap() {
  const surface = document.createElement("canvas");
  document.body.append(surface);
  surface.getBoundingClientRect = () => ({ left: 20, top: 30, width: 400, height: 800 }) as DOMRect;
  Object.defineProperties(surface, { clientWidth: { value: 400 }, clientHeight: { value: 800 } });
  const captured = new Set<number>();
  surface.setPointerCapture = (id) => {
    captured.add(id);
  };
  surface.hasPointerCapture = (id) => captured.has(id);
  surface.releasePointerCapture = (id) => {
    captured.delete(id);
    surface.dispatchEvent(new PointerEvent("lostpointercapture", { pointerType: "touch", pointerId: id }));
  };
  const camera = new PerspectiveCamera(38, 0.5, 0.1, 1000);
  const controls = new MapControls(camera, surface);
  controls.enableRotate = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.panSpeed = 2;
  controls.minDistance = WORLDMAP_CAMERA_ZOOM.minDistance;
  controls.maxDistance = WORLDMAP_CAMERA_ZOOM.maxDistance;
  const place = (distance: number) => {
    const pitch = resolveWorldmapCameraPitchRadians(distance);
    camera.position.copy(controls.target).add(new Vector3(0, Math.sin(pitch) * distance, Math.cos(pitch) * distance));
  };
  place(20);
  controls.update();
  const coordinator = new WorldmapZoomCoordinator({ initialDistance: 20, ...WORLDMAP_CAMERA_ZOOM });
  const navigation = new TouchCameraNavigation(controls, {
    begin: () => {
      coordinator.beginDirectManipulation(camera.position.distanceTo(controls.target));
    },
    zoom: (distance) => {
      place(coordinator.applyDirectDistance(distance).actualDistance);
    },
    end: () => coordinator.endDirectManipulation(),
    changed: () => {
      controls.update();
    },
  });
  const manager = new InputManager(
    SceneName.WorldMap,
    { getCurrentScene: () => SceneName.WorldMap } as SceneManager,
    new Raycaster(),
    new Vector2(),
    camera,
    navigation,
  );
  manager.setSurface(surface);
  manager.activate();
  const click = vi.fn();
  const order = vi.fn();
  manager.addListener("click", click);
  manager.addListener("contextmenu", order);
  const send = (type: string, id: number, x: number, y = 400, target: HTMLElement = surface) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: id,
        pointerType: "touch",
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    );
  const distance = () => camera.position.distanceTo(controls.target);
  const groundPoint = (x: number, y = 400) => {
    camera.updateMatrixWorld();
    const raycaster = new Raycaster();
    raycaster.setFromCamera(new Vector2((x - 20) / 200 - 1, -(y - 30) / 400 + 1), camera);
    return raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3())!;
  };
  cleanups.push(() => {
    manager.destroy();
    controls.dispose();
    surface.remove();
  });
  return { surface, controls, camera, coordinator, manager, captured, send, distance, groundPoint, click, order };
}

function overlay(layer: string) {
  const panel = document.createElement("div");
  if (layer !== "dom") panel.dataset.gameLayer = layer;
  const button = panel.appendChild(document.createElement("button"));
  document.body.append(panel);
  cleanups.push(() => panel.remove());
  return button;
}

function expectWindowPinch(map: ReturnType<typeof createMap>, target: HTMLElement) {
  const moved = vi.fn();
  target.addEventListener("pointermove", moved);
  map.send("pointerdown", 1, 120, 400, target);
  map.send("pointerdown", 2, 200, 400, target);
  map.send("pointermove", 2, 260, 400, target);
  map.send("pointerup", 2, 260, 400, target);
  map.send("pointerup", 1, 120, 400, target);
  expect(moved).toHaveBeenCalledTimes(1);
  expect(map.distance()).toBeCloseTo(20);
  expect(map.click).not.toHaveBeenCalled();
}

describe("touch navigation with real MapControls and scene input", () => {
  it.each([
    ["Build sign", "labels", "surface"],
    ["army slot", "frame", "frame"],
    ["minimap", "frame", "labels"],
    ["Blitz army slot", "dom", "surface"],
    ["Blitz minimap", "dom", "dom"],
  ])("takes over a pinch that starts on the %s without pressing it", (_, first, second) => {
    const map = createMap();
    const button = overlay(first);
    const other = second === "surface" ? map.surface : overlay(second);
    const press = vi.fn();
    const cancel = vi.fn();
    button.onclick = press;
    button.parentElement!.onpointercancel = cancel;
    const start = () => button.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true }));
    map.send("pointerdown", 1, 100, 400, button);
    expect(start()).toBe(true);
    map.send("pointermove", 1, 120, 400, button);
    map.send("pointerdown", 2, 200, 400, other);
    expect(start()).toBe(false);
    expect(cancel).toHaveBeenCalledTimes(1);
    map.send("pointermove", 2, 240, 400, other);
    expect(map.distance()).toBeCloseTo((20 * 80) / 120);
    map.send("pointerup", 1, 120, 400, button);
    map.send("pointerup", 2, 240, 400, other);
    expect(map.click).not.toHaveBeenCalled();
    expect(map.order).not.toHaveBeenCalled();
    expect(map.captured.size).toBe(0);
    map.send("pointerdown", 3, 120, 400, button);
    const nativeTap = start();
    map.send("pointerup", 3, 120, 400, button);
    if (nativeTap) button.click();
    expect(press).toHaveBeenCalledTimes(1);
  });

  it.each(["frame", "sheet"])("forgets a removed %s when its finger lifts over the map", (layer) => {
    const map = createMap();
    const button = overlay(layer);
    if (layer === "sheet") button.dataset.kitSheet = "";
    map.send("pointerdown", 1, 120, 400, button);
    button.parentElement!.remove();
    map.send("lostpointercapture", 1, 120);
    map.send("pointerup", 1, 120);
    expect(map.click).not.toHaveBeenCalled();
    map.send("pointerdown", 2, 200);
    map.send("pointerup", 2, 200);
    expect(map.click).toHaveBeenCalledTimes(1);
    expect(map.captured.size).toBe(0);
  });

  it("takes the second finger over a HUD button when the first is on the map", () => {
    const map = createMap();
    const button = overlay("frame");
    map.send("pointerdown", 1, 120);
    map.send("pointerdown", 2, 200, 400, button);
    map.send("pointermove", 1, 80);
    map.send("pointerup", 2, 200, 400, button);
    map.send("pointerup", 1, 80);
    expect(map.distance()).toBeCloseTo((20 * 80) / 120);
    expect(map.click).not.toHaveBeenCalled();
  });

  it.each(["data-kit-sheet", "role", "data-kit-modal"])(
    "leaves two touches with the open window marked by %s",
    (attribute) => {
      const map = createMap();
      const child = overlay("panel");
      const panel = child.parentElement!;
      panel.setAttribute(attribute, attribute === "role" ? "dialog" : "");
      const target = attribute === "data-kit-modal" ? panel : child;
      expectWindowPinch(map, target);
    },
  );

  it("leaves a spread on the open HUD page with its content", async () => {
    const map = createMap();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      const page = createElement(HudPage, {
        label: "Board",
        icon: "menu",
        onClose: vi.fn(),
        children: createElement("ol"),
      });
      await act(async () => root.render(page));
      expectWindowPinch(map, host.querySelector("ol")!);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("zooms the exposed map beside a sheet", () => {
    const map = createMap();
    overlay("panel").dataset.kitSheet = "";
    map.send("pointerdown", 1, 120);
    map.send("pointerdown", 2, 200);
    map.send("pointermove", 2, 240);
    map.send("pointerup", 2, 240);
    map.send("pointerup", 1, 120);
    expect(map.distance()).toBeCloseTo((20 * 80) / 120);
    expect(map.click).not.toHaveBeenCalled();
  });

  it("reserves both fingers for turning a placement, even as the span and midpoint change", () => {
    const map = createMap();
    const turn = vi.fn();
    map.manager.placement = () => ({ turn });
    const target = map.controls.target.clone();
    const position = map.camera.position.clone();
    map.send("pointerdown", 1, 120);
    map.send("pointerdown", 2, 200);
    map.send("pointermove", 2, 350, 410);
    expect(turn).not.toHaveBeenCalled();
    map.send("pointermove", 2, 180, 504);
    map.send("pointermove", 2, 280, 400);
    map.send("pointerup", 2, 280);
    map.send("pointerup", 1, 120);
    expect(turn.mock.calls).toEqual([[1], [-1]]);
    expect(map.controls.target.distanceTo(target)).toBeLessThan(1e-8);
    expect(map.camera.position.distanceTo(position)).toBeLessThan(1e-8);
    expect(map.click).not.toHaveBeenCalled();
    expect(map.order).not.toHaveBeenCalled();
  });

  it("turns with the right button without cancelling on the native menu, but cancels on a short press", () => {
    const map = createMap();
    const turn = vi.fn();
    map.manager.placement = () => ({ turn });
    const mouse = (type: string, x: number) =>
      map.surface.dispatchEvent(
        new PointerEvent(type, {
          pointerType: "mouse",
          pointerId: 1,
          button: 2,
          clientX: x,
          clientY: 300,
          cancelable: true,
        }),
      );
    mouse("pointerdown", 120);
    mouse("contextmenu", 120);
    mouse("pointermove", 126);
    expect(turn).not.toHaveBeenCalled();
    mouse("pointermove", 240);
    mouse("pointermove", 180);
    mouse("pointerup", 180);
    mouse("contextmenu", 180);
    expect(turn.mock.calls).toEqual([[2], [-1]]);
    expect(map.order).not.toHaveBeenCalled();
    mouse("pointerdown", 180);
    mouse("pointerup", 183);
    expect(map.order).toHaveBeenCalledTimes(1);
    expect(map.click).not.toHaveBeenCalled();
  });

  it("pans with one finger without zoom, selects neither on drag nor release, and stops immediately", () => {
    const map = createMap();
    map.send("pointerdown", 1, 120);
    map.send("pointermove", 1, 140);
    const anchor = map.groundPoint(140);
    map.send("pointermove", 1, 180);
    expect(map.groundPoint(180).distanceTo(anchor)).toBeLessThan(1e-8);
    expect(map.distance()).toBeCloseTo(20);
    map.send("pointerup", 1, 180);
    const position = map.camera.position.clone();
    for (let i = 0; i < 60; i++) map.controls.update();
    expect(map.camera.position.distanceTo(position)).toBeLessThan(1e-8);
    expect(map.click).not.toHaveBeenCalled();
    expect(map.order).not.toHaveBeenCalled();
    expect(map.captured.size).toBe(0);
    expect(map.controls.enableDamping).toBe(true);
  });

  it("rebaselines 1 → 2 → 1 without a camera jump or a leftover zoom", () => {
    const map = createMap();
    map.send("pointerdown", 1, 120);
    map.send("pointermove", 1, 140);
    const before = map.camera.position.clone();
    map.send("pointerdown", 2, 300);
    expect(map.camera.position.distanceTo(before)).toBeLessThan(1e-8);
    const anchor = map.groundPoint(220);
    map.send("pointermove", 2, 301);
    expect(map.distance()).toBeCloseTo((20 * 160) / 161);
    expect(map.groundPoint(220.5).distanceTo(anchor)).toBeLessThan(1e-8);
    expect(map.camera.position.distanceTo(before)).toBeLessThan(0.2);
    map.send("pointerup", 2, 301);
    const pinchDistance = map.distance();
    const panAnchor = map.groundPoint(140);
    map.send("pointermove", 1, 170);
    expect(map.distance()).toBeCloseTo(pinchDistance);
    expect(map.groundPoint(170).distanceTo(panAnchor)).toBeLessThan(1e-8);
    map.send("pointerup", 1, 170);
    expect(map.click).not.toHaveBeenCalled();
  });

  it("anchors an off-centre pinch while changing pitch and clamps both zoom limits", () => {
    const map = createMap();
    map.send("pointerdown", 1, 80, 240);
    map.send("pointerdown", 2, 180, 240);
    const anchor = map.groundPoint(130, 240);
    map.send("pointermove", 2, 280, 240);
    expect(map.distance()).toBeCloseTo(10);
    expect(map.groundPoint(180, 240).distanceTo(anchor)).toBeLessThan(1e-8);
    expect(Math.asin((map.camera.position.y - map.controls.target.y) / map.distance())).toBeCloseTo(
      resolveWorldmapCameraPitchRadians(10),
    );
    map.send("pointermove", 2, 380, 240);
    expect(map.distance()).toBeCloseTo(10);
    map.send("pointermove", 2, 81, 240);
    expect(map.distance()).toBeCloseTo(45);
  });

  it.each(["pointercancel", "lostpointercapture", "blur", "hidden", "deactivate", "surface"])(
    "cancels all pointers on %s and lets a new finger pan without zoom",
    (interruption) => {
      const map = createMap();
      map.send("pointerdown", 1, 100);
      map.send("pointerdown", 2, 200);
      if (interruption === "blur") window.dispatchEvent(new Event("blur"));
      else if (interruption === "hidden") {
        vi.spyOn(document, "hidden", "get").mockReturnValue(true);
        document.dispatchEvent(new Event("visibilitychange"));
      } else if (interruption === "deactivate") {
        map.manager.deactivate();
        map.manager.activate();
      } else if (interruption === "surface") {
        map.manager.setSurface(document.createElement("canvas"));
        map.manager.setSurface(map.surface);
      } else map.send(interruption, 1, 100);
      expect(map.captured.size).toBe(0);
      map.send("pointerdown", 3, 120);
      map.send("pointermove", 3, 160);
      expect(map.distance()).toBeCloseTo(20);
      map.send("pointerup", 3, 160);
      expect(map.click).not.toHaveBeenCalled();
      expect(map.order).not.toHaveBeenCalled();
    },
  );

  it("keeps finger jitter still for taps and holds, and suppresses a release after a held order", () => {
    vi.useFakeTimers();
    const map = createMap();
    const before = map.camera.position.clone();
    map.send("pointerdown", 1, 120);
    map.send("pointermove", 1, 126);
    map.send("pointerup", 1, 126);
    expect(map.click).toHaveBeenCalledTimes(1);
    expect(map.camera.position.distanceTo(before)).toBeLessThan(1e-8);
    map.send("pointerdown", 2, 120);
    vi.advanceTimersByTime(500);
    map.send("pointermove", 2, 180);
    map.send("pointerup", 2, 180);
    expect(map.order).toHaveBeenCalledTimes(1);
    expect(map.click).toHaveBeenCalledTimes(1);
    expect(map.camera.position.distanceTo(before)).toBeLessThan(1e-8);
  });
});
