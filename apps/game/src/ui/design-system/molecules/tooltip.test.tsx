import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { showArmyDeploymentTooltip } from "@/three/scenes/worldmap-army-deployment";
import { Tooltip, clampTooltipCoordinates } from "./tooltip";

vi.mock("@/utils/can-issue-orders", () => ({
  canIssueOrders: () => true,
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn(() => ({
      matches: false,
      media: "",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => {
    useTooltipStore.setState({ tooltip: null });
    root.unmount();
  });
  host.remove();
});

describe("Tooltip viewport clamping", () => {
  it("clamps coordinates strictly within the viewport inset even when a tip exceeds the viewport width", () => {
    expect(clampTooltipCoordinates(320, 200, 180, 40, 390, 844)).toEqual({ left: 202, top: 200 });
    expect(clampTooltipCoordinates(-20, -10, 180, 40, 360, 740)).toEqual({ left: 8, top: 8 });
    expect(clampTooltipCoordinates(50, 200, 400, 40, 360, 740)).toEqual({ left: 8, top: 200 });
  });

  it("clamps fixed tooltips rendered near the right edge of a 390px phone viewport", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    const widthSpy = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(220);
    const heightSpy = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(44);
    try {
      act(() => {
        useTooltipStore.setState({
          tooltip: {
            content: <span>Wheat</span>,
            fixed: { x: 310, y: 360 },
            held: true,
          },
        });
        root.render(<Tooltip />);
      });
      const tip = document.getElementById("tooltip-root");
      expect(tip).not.toBeNull();
      expect(tip?.style.left).toBe("162px");
      expect(tip?.style.top).toBe("360px");
    } finally {
      widthSpy.mockRestore();
      heightSpy.mockRestore();
    }
  });

  it("clamps army deployment tooltips using measured tip width instead of a caller-side width guess", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    const widthSpy = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(180);
    const heightSpy = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(36);
    try {
      act(() => {
        showArmyDeploymentTooltip({ x: 250, y: 360 });
        root.render(<Tooltip />);
      });
      const tip = document.getElementById("tooltip-root");
      expect(tip).not.toBeNull();
      expect(tip?.style.left).toBe("202px");
      expect(tip?.style.top).toBe("318px");
    } finally {
      widthSpy.mockRestore();
      heightSpy.mockRestore();
    }
  });
});
