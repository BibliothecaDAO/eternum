import { expect, it } from "vitest";
import { CONTRACT, CONTRACT_LINES } from "./contract-constants";

it("holds each contract constant under one key, so none is lost to a later line of the same name", () => {
  const keys = CONTRACT_LINES.map(({ key }) => key);
  expect(keys).toEqual([...new Set(keys)]);
  expect(Object.keys(CONTRACT)).toEqual(keys);
});
