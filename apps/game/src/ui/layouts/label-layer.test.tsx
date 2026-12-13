import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";

import { LabelLayer } from "./label-layer";

it("puts the map's markers away while the season's end plays, and brings them back after it", () => {
  const page = document.createElement("div");
  act(() => createRoot(page).render(<LabelLayer />));
  const layer = page.querySelector("#labelrenderer")!;
  layer.append("10,000");
  expect(layer.classList.contains("opacity-0")).toBe(false);
  act(() => useSeasonEndingStore.setState({ phase: "mistHolds" }));
  expect(page.querySelector("#labelrenderer")).toBe(layer);
  expect(layer.classList.contains("opacity-0")).toBe(true);
  expect(layer.textContent).toBe("10,000");
  act(() => useSeasonEndingStore.setState({ phase: "over" }));
  expect(layer.classList.contains("opacity-0")).toBe(false);
});
