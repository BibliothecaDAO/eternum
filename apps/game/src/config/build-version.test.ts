import { expect, it } from "vitest";

import { buildVersionOf } from "./build-version";

it("names a deployed commit by git's short form, at that commit's page", () => {
  expect(buildVersionOf("91fa88fc3ca25cb74578e81c9310b73b228123d1")).toEqual({
    name: "91fa88f",
    address: "https://github.com/BibliothecaDAO/eternum/commit/91fa88fc3ca25cb74578e81c9310b73b228123d1",
  });
});

it("names a named build by its name, and nothing for a build with no version", () => {
  expect(buildVersionOf("athanor")).toEqual({ name: "athanor", address: "https://github.com/BibliothecaDAO/eternum" });
  expect(buildVersionOf("")).toBeNull();
});
