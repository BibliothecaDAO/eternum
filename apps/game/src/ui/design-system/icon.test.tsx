import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Icon, SvgIcon } from "./icon";
import {
  aspectMeaning,
  bannerIconUrl,
  iconDefinition,
  iconMeanings,
  iconUrl,
  orderMeaning,
  resourceMeaning,
  type IconMeaning,
} from "./icon-meaning";
import { HexMarker } from "./hex-marker";
import { realmMeaning, realmMarkerMeaning, rewardChestMeaning } from "./domain-icon-meaning";
import { sharedWords, aspects, orders, type ResourcesIds } from "@bibliothecadao/types";

describe("semantic icons", () => {
  it("gives every realm level its own portrait and hex emblem", () => {
    for (const level of [0, 1, 2, 3]) {
      expect(iconDefinition(realmMeaning(level)).art).toBe(`realm-${level}`);
      const badge = renderToStaticMarkup(
        <svg>
          <HexMarker name={realmMarkerMeaning(level)} owner="own" value={String(level)} />
        </svg>,
      );
      expect(badge).toContain(`/icons/facets/64/map-realm-${level}.webp`);
      expect(badge).toContain(`>${level}</text>`);
      expect(badge).toContain("var(--hud-own)");
    }
    for (const invalid of [-1, 4, 1.5, NaN]) expect(() => realmMeaning(invalid)).toThrow("Unknown realm level");
  });
  it.each(iconMeanings)("renders %s with shipped artwork", (name) => {
    const html = renderToStaticMarkup(<Icon name={name} size={32} />);
    const img = new DOMParser().parseFromString(html, "text/html").querySelector("img")!;
    expect(img.getAttribute("data-icon")).toBe(name);
    expect(img.getAttribute("src")).toBe(iconUrl(name));
    expect(existsSync(resolve("public", iconUrl(name).slice(1)))).toBe(true);
    expect(img.getAttribute("width")).toBe("32");
  });
  it("uses each shipped banner painting for every meaning of its mark and keeps control icons separate", () => {
    const folder = "/images/hud/headers/";
    const paintings = new Set(readdirSync(resolve("public", folder.slice(1))));
    const used = new Set<string>();
    for (const name of iconMeanings) {
      const file = `${iconDefinition(name).art}.webp`;
      if (paintings.has(file)) {
        expect(bannerIconUrl(name)).toBe(folder + file);
        expect(bannerIconUrl(name, 256)).toBe(folder + file);
        expect(iconUrl(name)).not.toBe(folder + file);
        used.add(file);
      } else {
        expect(bannerIconUrl(name)).toBe(iconUrl(name, 128));
      }
    }
    expect(used).toEqual(paintings);
  });
  it("keeps Transfer, Move, Production and Settings distinct", () => {
    expect(iconDefinition("transfer").art).toBe("transfer");
    expect(iconUrl("transfer")).toBe("/icons/facets/64/transfer.webp");
    expect(iconUrl(resourceMeaning(25))).toBe("/icons/facets/64/donkey.webp");
    expect(iconDefinition("move").art).toBe("move");
    expect(iconDefinition("production").art).toBe("production");
    expect(iconDefinition("settings").art).toBe("settings");
    expect(
      new Set((["transfer", "move", "production", "settings"] satisfies IconMeaning[]).map((name) => iconUrl(name)))
        .size,
    ).toBe(4);
  });
  it("resolves every resource ID and all Orders", () => {
    for (let id = 1; id <= 58; id++) expect(iconDefinition(resourceMeaning(id)).label.length).toBeGreaterThan(0);
    for (let id = 0; id < 17; id++) expect(orderMeaning(id)).toMatch(/^order-/);
    expect(iconDefinition("depth-1").label).toBe(sharedWords.layerNames[1]);
    expect(iconDefinition("depth-2").label).toBe(sharedWords.layerNames[2]);
    expect(iconDefinition("depth-3").label).toBe(sharedWords.layerNames[3]);
    expect(() => resourceMeaning(999 as ResourcesIds)).toThrow("Unknown resource icon");
    expect(() => orderMeaning(999)).toThrow("Unknown Order icon");
  });
  it("selects a larger export for a large portrait and preserves its accessible label", () => {
    const html = renderToStaticMarkup(<Icon name="knight-t3" size={80} alt="Knight tier 3" />);
    expect(html).toContain("/icons/facets/256/knight-t3.webp");
    expect(html).toContain('alt="Knight tier 3"');
    expect(html).not.toContain('aria-hidden="true"');
  });
  it("uses the same artwork in the SVG minimap", () => {
    const html = renderToStaticMarkup(
      <svg>
        <SvgIcon name="map-realm" />
      </svg>,
    );
    expect(html).toContain(`href="${iconUrl("map-realm")}"`);
  });
  it("repeats ownership as colour and shape while keeping the value badge", () => {
    const markup = (owner: "own" | "ally" | "enemy" | "neutral") =>
      renderToStaticMarkup(
        <svg>
          <HexMarker name="map-realm" owner={owner} value="3" />
        </svg>,
      );
    expect(markup("own")).toContain("var(--hud-own)");
    expect(markup("own")).toContain("<circle");
    expect(markup("ally")).toContain("var(--hud-ally)");
    expect(markup("ally")).toContain('width="4.4"');
    expect(markup("enemy")).toContain("var(--hud-enemy)");
    expect(markup("enemy")).toContain("M0 -3 L3 2 L-3 2 Z");
    expect(markup("own")).toContain(">3</text>");
    // Nobody's (a beast's) is red as an enemy's, told apart by its diamond.
    expect(markup("neutral")).toContain("stroke:var(--hud-enemy)");
    expect(markup("neutral")).toContain("M0 -3 L3 0 L0 3 L-3 0 Z");
  });
});

it("uses the unmodified LORDS token mark for resource, DOM and SVG consumers at every delivery size", () => {
  expect(resourceMeaning(37)).toBe("lords");
  for (const size of [64, 128, 256] as const) {
    expect(iconUrl(resourceMeaning(37), size)).toBe("/tokens/lords.svg");
    const html = renderToStaticMarkup(<Icon name="lords" size={size} />);
    expect(html).toContain('src="/tokens/lords.svg"');
    expect(html).not.toContain("rotate");
  }
  expect(
    renderToStaticMarkup(
      <svg>
        <SvgIcon name="lords" />
      </svg>,
    ),
  ).toContain('href="/tokens/lords.svg"');
});

it("keeps reward rank artwork separate from map crates at every display size", () => {
  for (const band of [0, 1, 2, 3, 4]) {
    for (const opened of [false, true]) {
      const meaning = rewardChestMeaning(band, opened);
      for (const size of [16, 22, 26, 176, 192]) {
        expect(renderToStaticMarkup(<Icon name={meaning} size={size} />)).toContain(
          `/images/blitz-chests/band-${band}-${opened ? "opened" : "sealed"}.webp`,
        );
      }
    }
  }
  expect(iconUrl("chest")).toBe("/icons/facets/64/chest.webp");
  expect(rewardChestMeaning()).toBe("reward-chest");
  for (const invalid of [-1, 5, 1.5, NaN])
    expect(() => rewardChestMeaning(invalid)).toThrow("Unknown reward chest band");
});

it("serves the 16 approved Order Facets and 4 Aspect Facets through the facets webp pipeline", () => {
  for (const { orderId, orderName } of orders.filter((order) => order.orderId > 0)) {
    const slug = orderName.toLowerCase();
    const meaning = orderMeaning(orderId);
    for (const pixels of [64, 128, 256] as const) {
      expect(iconUrl(meaning, pixels)).toBe(`/icons/facets/${pixels}/order-${slug}.webp`);
      expect(existsSync(resolve("public", iconUrl(meaning, pixels).slice(1)))).toBe(true);
    }
  }
  for (const { id, name } of aspects) {
    const slug = name.toLowerCase();
    const meaning = aspectMeaning(id);
    for (const pixels of [64, 128, 256] as const) {
      expect(iconUrl(meaning, pixels)).toBe(`/icons/facets/${pixels}/aspect-${slug}.webp`);
      expect(existsSync(resolve("public", iconUrl(meaning, pixels).slice(1)))).toBe(true);
    }
  }
});
