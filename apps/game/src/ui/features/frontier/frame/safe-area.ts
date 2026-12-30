import type { SafeArea } from "./frame-screen";

export const LEAST_MARGIN = 8;

const safeAreaOf = (surface: HTMLElement): SafeArea => {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);";
  surface.append(probe);
  const style = getComputedStyle(probe);
  const inset = (value: string) => Math.max(LEAST_MARGIN, parseFloat(value) || 0);
  const safe = {
    top: inset(style.paddingTop),
    right: inset(style.paddingRight),
    bottom: inset(style.paddingBottom),
    left: inset(style.paddingLeft),
  };
  probe.remove();
  return safe;
};

export const readSafeArea = (surface: HTMLElement): ((width: number, height: number) => SafeArea) => {
  let measured = "";
  let safe: SafeArea;
  return (width, height) => {
    const held = `${width}x${height}@${window.screen.orientation?.angle}`;
    if (held !== measured) {
      safe = safeAreaOf(surface);
      measured = held;
    }
    return safe;
  };
};
