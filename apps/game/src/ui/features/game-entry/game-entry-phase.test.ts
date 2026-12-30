// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  isGameEntryPreflightComplete,
  resolveGameEntryBlockingError,
  resolveGameEntryModalPhase,
} from "./game-entry-phase";

describe("game entry phase resolution", () => {
  it("marks spectator preflight complete without waiting for settlement checks", () => {
    expect(
      isGameEntryPreflightComplete({
        isSpectateMode: true,
        hasAccount: true,
        settlementCheckComplete: false,
      }),
    ).toBe(true);
  });

  it("waits for settlement checks before play entry", () => {
    expect(
      isGameEntryPreflightComplete({
        isSpectateMode: false,
        hasAccount: true,
        settlementCheckComplete: false,
      }),
    ).toBe(false);
  });

  it("surfaces a blocking error when world metadata resolves to an unknown mode", () => {
    const error = resolveGameEntryBlockingError({
      worldAvailabilityErrorMessage: null,
      isCheckingWorldAvailability: false,
      isWorldAvailable: true,
      hasWorldMeta: true,
      worldMode: "unknown",
    });

    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toContain("settings");
  });

  it.each([
    { time: "before", hasAccount: true, canPlay: false, phase: "waiting" },
    { time: "before", hasAccount: false, canPlay: false, phase: "waiting" },
    { time: "over", hasAccount: true, canPlay: false, phase: "ended" },
    { time: "over", hasAccount: true, canPlay: true, phase: "ended" },
    { time: "over", hasAccount: false, canPlay: false, phase: "ended" },
    { time: "open", hasAccount: true, canPlay: false, phase: "error" },
  ] as const)("a failed read never hides a known time: $time is $phase", ({ phase, ...viewer }) => {
    for (const failure of [
      { bootstrapStatus: "error", hasPhaseError: false },
      { bootstrapStatus: "ready", hasPhaseError: true },
    ] as const)
      expect(
        resolveGameEntryModalPhase({
          ...failure,
          ...viewer,
          isSpectateMode: false,
          worldMode: "frontier",
          isCheckingWorldAvailability: false,
          hasWorldMeta: true,
          isSeasonMode: true,
          checksComplete: true,
        }),
      ).toBe(phase);
  });

  it("says when Eternum settlement opens without offering a position, whatever else is still loading", () => {
    for (const bootstrapStatus of ["loading", "ready"] as const) {
      expect(
        resolveGameEntryModalPhase({
          bootstrapStatus,
          hasPhaseError: false,
          isSpectateMode: false,
          worldMode: "eternum",
          isCheckingWorldAvailability: false,
          hasWorldMeta: true,
          isSeasonMode: true,
          checksComplete: true,
          canPlay: false,
          time: "before",
          hasAccount: true,
        }),
        bootstrapStatus,
      ).toBe("waiting");
    }
  });
});

describe("Eternum dev settlement", () => {
  const input = {
    bootstrapStatus: "ready" as const,
    hasPhaseError: false,
    isSpectateMode: false,
    worldMode: "eternum",
    isCheckingWorldAvailability: false,
    hasWorldMeta: true,
    isSeasonMode: true,
    checksComplete: true,
    canPlay: true,
    time: "open" as const,
    hasAccount: true,
  };
  it("allows another realm only for dev games", () => {
    expect(resolveGameEntryModalPhase({ ...input, isEternumDevMode: true, isSettlingAdditionalRealm: true })).toBe(
      "settlement",
    );
    expect(resolveGameEntryModalPhase({ ...input, isEternumDevMode: false, isSettlingAdditionalRealm: true })).toBe(
      "ready",
    );
  });
});

describe("the player's account at game entry", () => {
  const frontier = {
    bootstrapStatus: "ready" as const,
    hasPhaseError: false,
    isSpectateMode: false,
    worldMode: "frontier",
    isCheckingWorldAvailability: false,
    hasWorldMeta: true,
    hasAccount: false,
    isSeasonMode: true,
    checksComplete: false,
    canPlay: false,
    time: "open" as const,
  };

  it("offers no way to play before the account exists", () => {
    expect(resolveGameEntryModalPhase(frontier)).toBe("account");
  });

  it("founds once the account has joined", () => {
    expect(resolveGameEntryModalPhase({ ...frontier, hasAccount: true, checksComplete: true })).toBe("settlement");
  });

  it("hands a player without an account from the loader to the account phase", () => {
    expect(
      isGameEntryPreflightComplete({ isSpectateMode: false, hasAccount: false, settlementCheckComplete: false }),
    ).toBe(true);
  });

  it("lets a spectator in without an account", () => {
    expect(resolveGameEntryModalPhase({ ...frontier, isSpectateMode: true })).toBe("ready");
  });
});
