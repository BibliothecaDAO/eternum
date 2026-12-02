import { ASPECT_HEX } from "@/tokens";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { catalogOrder, orders } from "@bibliothecadao/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let three: typeof import("three");
let SettlementAppearance: typeof import("./settlement-appearance").SettlementAppearance;

beforeEach(async () => {
  vi.resetModules();
  three = await import("three");
  ({ SettlementAppearance } = await import("./settlement-appearance"));
});

const artwork = { width: 100, height: 100 } as HTMLImageElement;
function harness() {
  const context = {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    fillStyle: "",
    globalCompositeOperation: "",
  };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  const source = new three.Group();
  const bannerGeometry = new three.BoxGeometry();
  const trimGeometry = new three.BoxGeometry();
  const material = new three.MeshStandardMaterial();
  const bannerSource = new three.Mesh(bannerGeometry, material);
  bannerSource.userData.orderCloth = "banner";
  const trimSource = new three.Mesh(trimGeometry, material);
  trimSource.userData.orderCloth = "trim";
  source.add(bannerSource, trimSource);
  const banner = new three.Mesh(bannerGeometry, material.clone());
  const trim = new three.Mesh(trimGeometry, material.clone());
  const appearance = new SettlementAppearance(source, [banner, trim]);
  return {
    appearance,
    banner,
    trim,
    context,
    dispose: () => {
      appearance.dispose();
      banner.material.dispose();
      trim.material.dispose();
      material.dispose();
      bannerGeometry.dispose();
      trimGeometry.dispose();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("realm order heraldry", () => {
  it("dyes realm cloth in the Order's Aspect color instead of owned green and keeps the newest selection when loads overlap", async () => {
    const pending: Array<(image: HTMLImageElement) => void> = [];
    const load = vi
      .spyOn(three.ImageLoader.prototype, "loadAsync")
      .mockImplementation(() => new Promise((resolve) => pending.push(resolve)));
    const model = harness();
    expect(() => model.appearance.setRelationship("owned")).toThrow(
      "Only non-realm settlements take relationship cloth",
    );
    const first = model.appearance.setOrder(1);
    const latest = model.appearance.setOrder(7);
    expect(load).toHaveBeenCalledTimes(orders.length);
    for (const order of orders) {
      expect(load).toHaveBeenCalledWith(iconUrl(orderMeaning(order.orderId), 256));
    }
    for (const resolve of pending) resolve(artwork);
    await latest;
    const selected = model.banner.material.map;
    expect(selected?.name).toBe("Realm order heraldry");
    const expectedHex = ASPECT_HEX[catalogOrder(7).aspect!].toLowerCase();
    expect(`#${model.trim.material.color.getHexString()}`.toLowerCase()).toBe(expectedHex);
    expect(`#${model.trim.material.color.getHexString()}`.toLowerCase()).not.toBe("#438b46");
    expect(model.trim.material.map).toBeNull();
    await first;
    expect(model.banner.material.map).toBe(selected);
    expect(model.context.drawImage).toHaveBeenCalledOnce();
    model.dispose();
  });

  it("does not install late artwork after disposal and rejects unknown orders", async () => {
    const finishes: Array<(image: HTMLImageElement) => void> = [];
    vi.spyOn(three.ImageLoader.prototype, "loadAsync").mockImplementation(
      () =>
        new Promise((done) => {
          finishes.push(done);
        }),
    );
    const model = harness();
    await expect(model.appearance.setOrder(-1)).rejects.toThrow("Unknown realm order");
    const pending = model.appearance.setOrder(1);
    const placeholder = model.banner.material.map;
    const release = vi.spyOn(placeholder!, "dispose");
    model.appearance.dispose();
    for (const resolve of finishes) resolve(artwork);
    await pending;
    expect(model.banner.material.map).toBe(placeholder);
    expect(release).toHaveBeenCalledOnce();
    expect(model.context.drawImage).not.toHaveBeenCalled();
    model.dispose();
  });
});
