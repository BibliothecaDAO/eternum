import { afterAll, expect, it, vi } from "vitest";

const DEPLOYED = vi.hoisted(() => {
  const commit = "91fa88fc3ca25cb74578e81c9310b73b228123d1";
  vi.stubEnv("VITE_PUBLIC_GAME_VERSION", commit);
  return commit;
});

import { RUNNING_BUILD } from "./build-version";

afterAll(() => vi.unstubAllEnvs());

it("names a deployed commit by git's short form, at that commit's page", () => {
  expect(RUNNING_BUILD).toEqual({
    name: "91fa88f",
    address: `https://github.com/BibliothecaDAO/eternum/commit/${DEPLOYED}`,
  });
});
