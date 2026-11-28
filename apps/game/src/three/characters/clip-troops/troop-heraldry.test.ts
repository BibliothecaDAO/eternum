import { ASPECT_HEX } from "@/tokens";
import { aspects, catalogOrder, orders } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { resolveTroopHeraldry, troopShieldEmblemKey } from "./troop-heraldry";

describe("resolveTroopHeraldry", () => {
  it("derives both shield emblem and cloth colour from every cataloged realm order and its aspect", () => {
    for (const order of orders) {
      if (order.orderId === 0) continue;
      const resolved = resolveTroopHeraldry({ realmOrder: order.orderId, fallbackColor: "#22aa44" });
      expect(resolved.shieldEmblem).toEqual({ kind: "order", orderId: order.orderId });
      expect(resolved.clothColor).toBe(order.aspect !== null ? ASPECT_HEX[order.aspect] : order.color);
    }
  });

  it("derives shield emblem and cloth colour from every cataloged realm aspect when no order is present", () => {
    for (const aspect of aspects) {
      const resolved = resolveTroopHeraldry({
        realmOrder: 0,
        realmAspect: aspect.id,
        fallbackColor: "#22aa44",
      });
      expect(resolved.shieldEmblem).toEqual({ kind: "aspect", aspect: aspect.id });
      expect(resolved.clothColor).toBe(ASPECT_HEX[aspect.id]);
    }
  });

  it("honours an explicit realm aspect ahead of a legacy order's aspect for cloth colour", () => {
    const giants = catalogOrder(1);
    const insight = aspects.find((aspect) => aspect.id !== giants.aspect)!;
    const resolved = resolveTroopHeraldry({
      realmOrder: giants.orderId,
      realmAspect: insight.id,
      fallbackColor: "#22aa44",
    });
    expect(resolved.shieldEmblem).toEqual({ kind: "order", orderId: giants.orderId });
    expect(resolved.clothColor).toBe(ASPECT_HEX[insight.id]);
  });

  it("falls back to the army's colour and a bare shield when neither order nor aspect is assigned", () => {
    expect(resolveTroopHeraldry({ realmOrder: undefined, fallbackColor: "#22aa44" })).toEqual({
      shieldEmblem: undefined,
      clothColor: "#22aa44",
    });
    expect(resolveTroopHeraldry({ realmOrder: 0, realmAspect: null, fallbackColor: "#aa2222" })).toEqual({
      shieldEmblem: undefined,
      clothColor: "#aa2222",
    });
    expect(resolveTroopHeraldry({ realmOrder: 999, fallbackColor: "#3366cc" })).toEqual({
      shieldEmblem: undefined,
      clothColor: "#3366cc",
    });
  });

  it("supports explicit shield emblem and cloth colour overrides while keeping one source", () => {
    const power = catalogOrder(12);
    const insight = aspects[3]!;
    expect(
      resolveTroopHeraldry({
        realmOrder: 1,
        fallbackColor: "#22aa44",
        shieldEmblemOverride: { kind: "order", orderId: power.orderId },
        clothColorOverride: "#112233",
      }),
    ).toEqual({
      shieldEmblem: { kind: "order", orderId: power.orderId },
      clothColor: "#112233",
    });

    expect(
      resolveTroopHeraldry({
        realmOrder: 1,
        fallbackColor: "#22aa44",
        shieldEmblemOverride: { kind: "aspect", aspect: insight.id },
      }),
    ).toEqual({
      shieldEmblem: { kind: "aspect", aspect: insight.id },
      clothColor: ASPECT_HEX[insight.id],
    });

    expect(
      resolveTroopHeraldry({
        realmOrder: power.orderId,
        realmAspect: insight.id,
        fallbackColor: "#22aa44",
        shieldEmblemOverride: null,
      }),
    ).toEqual({
      shieldEmblem: undefined,
      clothColor: "#22aa44",
    });
  });

  it("produces distinct stable keys for order, aspect, and bare shields", () => {
    expect(troopShieldEmblemKey(undefined)).toBe("");
    expect(troopShieldEmblemKey({ kind: "order", orderId: 1 })).toBe("order:1");
    expect(troopShieldEmblemKey({ kind: "aspect", aspect: 1 })).toBe("aspect:1");
  });
});
