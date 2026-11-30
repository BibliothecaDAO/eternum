import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import resources from "../../../../../asset-sources/facets/resources.json";
import history from "../../../../../asset-sources/rss-icons/history.json";

import { ResourceIconsLab } from "./resource-icons-lab";

it("draws each resource's Pre-Facets art in Inventory: its archived painting, or its glyph where none was kept", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<ResourceIconsLab />));
  const inventory = [...host.querySelectorAll("button")].find((button) => button.textContent === "Inventory")!;
  act(() => inventory.click());

  for (const [id, { meaning }] of Object.entries(resources)) {
    const entry = history.entries[meaning as keyof typeof history.entries];
    const preFacets = host.querySelector(`[data-resource-id="${id}"] figure[data-version="old"]`)!;
    const paintings = [...preFacets.querySelectorAll("img")].map((image) => image.getAttribute("src"));
    const glyphs = [...preFacets.querySelectorAll(".rss-history-glyph")].map((glyph) => glyph.textContent);
    if (entry.url) {
      expect(new Set(paintings), meaning).toEqual(new Set([`/lab${entry.url}`]));
      expect(glyphs, meaning).toEqual([]);
    } else {
      expect(paintings, meaning).toEqual([]);
      expect(new Set(glyphs), meaning).toEqual(new Set([entry.glyph]));
    }
  }
  act(() => root.unmount());
  host.remove();
});
