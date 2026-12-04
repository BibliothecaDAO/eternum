import { aspectName, catalogOrder, orders } from "@bibliothecadao/types";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";

import { RealmAspectLine, RealmAspectMark } from "./order-emblem";

afterEach(() => vi.restoreAllMocks());

it("names every Order's realm by its Aspect, with the Order only in the tip", () => {
  for (const { orderId, aspect, fullOrderName } of nonEmpty(orders.filter(({ aspect }) => aspect !== null))) {
    const line = renderToStaticMarkup(<RealmAspectLine orderId={orderId} />);
    expect(line).toContain(`data-realm-aspect="${aspect}"`);
    expect(line).toContain(`>${aspectName(aspect!)}</span>`);
    expect(line).toContain(`data-tip="${fullOrderName}"`);
    expect(line).not.toContain(`>${fullOrderName}<`);
  }
});

it("takes the realm's own Aspect over its Order's", () => {
  expect(renderToStaticMarkup(<RealmAspectLine orderId={1} homeAspect={3} />)).toContain(`>${aspectName(3)}</span>`);
});

it("draws nothing for a realm with no Aspect, and says so loudly in dev", () => {
  const loud = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const godless = catalogOrder(0).orderId;
  expect(renderToStaticMarkup(<RealmAspectLine orderId={godless} />)).toBe("");
  expect(renderToStaticMarkup(<RealmAspectMark orderId={undefined} />)).toBe("");
  expect(loud).toHaveBeenCalledWith("realm_without_aspect", { order: godless });
  expect(loud).toHaveBeenCalledWith("realm_without_aspect", { order: null });
});
