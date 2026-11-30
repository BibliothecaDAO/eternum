// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import resources from "../../../../../asset-sources/facets/resources.json";
import history from "../../../../../asset-sources/rss-icons/history.json";

import { ResourceIconsLab } from "./resource-icons-lab";

const PRE_FACETS_SIZES = 4;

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
    const row = host.querySelector(`[data-resource-id="${id}"]`)!;
    const paintings = [...row.querySelectorAll("img")].map((image) => image.getAttribute("src"));
    const glyphs = [...row.querySelectorAll(".rss-history-glyph")].map((glyph) => glyph.textContent);
    if (entry.url) {
      expect(paintings.filter((src) => src === `/lab${entry.url}`), meaning).toHaveLength(PRE_FACETS_SIZES);
      expect(glyphs, meaning).toEqual([]);
    } else {
      expect(paintings.filter((src) => src?.startsWith("/lab")), meaning).toEqual([]);
      expect(glyphs, meaning).toEqual(Array(PRE_FACETS_SIZES).fill(entry.glyph));
    }
  }
  act(() => root.unmount());
  host.remove();
});
