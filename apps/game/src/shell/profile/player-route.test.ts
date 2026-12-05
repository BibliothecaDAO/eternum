import { describe, expect, it } from "vitest";

import { realmsIdOfPlayerKey } from "./player-route";

describe("a player's page address", () => {
  it("reads the Realms id written in base 36", () => {
    expect(realmsIdOfPlayerKey("qc7af5")).toBe("0x5eed6481");
    expect(realmsIdOfPlayerKey("5bn4weu4x3ov8isao8jtrvfrfib6lvpfvlbiz89z7491ir4ku")).toBe(
      "0x5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5ee",
    );
  });

  it("opens no page for an address, a key out of base 36, zero or a number past a felt", () => {
    expect(realmsIdOfPlayerKey("0x5eed6481")).toBeNull();
    expect(realmsIdOfPlayerKey("QC7AF5")).toBeNull();
    expect(realmsIdOfPlayerKey("0")).toBeNull();
    expect(realmsIdOfPlayerKey("z".repeat(49))).toBeNull();
  });
});
