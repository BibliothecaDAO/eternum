import { message } from "../words/language";
import { describe, expect, it } from "vitest";
import { aspects } from "./aspects";
import { orders } from "./orders";

describe("Order Aspects", () => {
  it("places every canonical Order in exactly one of four complete Aspects", () => {
    expect(orders.map(({ orderId }) => orderId)).toEqual(Array.from({ length: 17 }, (_, index) => index));
    expect(orders.find(({ orderId }) => orderId === 0)?.aspect).toBeNull();
    expect(aspects.map(({ name }) => name)).toEqual([
      message("aspects.aspects.0.name"),
      message("aspects.aspects.1.name"),
      message("aspects.aspects.2.name"),
      message("aspects.aspects.3.name"),
    ]);
    expect(
      Object.fromEntries(
        aspects.map(({ id, name }) => [
          name,
          orders.filter(({ aspect }) => aspect === id).map(({ orderName }) => orderName),
        ]),
      ),
    ).toEqual({
      Prowess: ["Giants", "Skill", "Power", "Titans"],
      Luminary: ["Perfection", "Brilliance", "Protection", "Enlightenment"],
      Havoc: ["Rage", "Fury", "Vitriol", "Anger"],
      Insight: ["Fox", "Twins", "Reflection", "Detection"],
    });
  });
});
