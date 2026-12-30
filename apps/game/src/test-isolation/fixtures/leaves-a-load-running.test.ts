import { describe, it } from "vitest";

import { lateLoads } from "../../utils/late-loads";

describe.runIf(process.env.ETERNUM_FILE_BOUNDARY === "1")("a file that leaves a module loading", () => {
  it("starts a load and ends without waiting for it", () => {
    void lateLoads.load(() => import("./late-module"));
  });
});
