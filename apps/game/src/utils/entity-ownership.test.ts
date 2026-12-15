// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { SEAT_COLOURS, seatSide } from "@/tokens";
import { overrideSpectateIntent } from "./spectator-session";
import { watchedSide } from "./entity-ownership";

describe("seats (side-colours-4: a watching viewer sees each player in their seat's colour)", () => {
  afterEach(() => overrideSpectateIntent(false));
  it("tells nothing by seat while the viewer plays", () => {
    expect(watchedSide(0xbn)).toBeNull();
  });

  it("starts the 24 colours again past the 24th seat, and writes each initial in the ink its colour reads in", () => {
    expect(seatSide(24)).toEqual({ ...seatSide(0), seat: 24 });
    expect(seatSide(25).colour).toBe(SEAT_COLOURS[1]);
    expect(SEAT_COLOURS.map((_, seat) => (seatSide(seat) as { ink: string }).ink)).toContain("light");
    expect(new Set(SEAT_COLOURS).size).toBe(24);
  });
});
