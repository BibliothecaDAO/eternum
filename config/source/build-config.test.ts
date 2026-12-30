import { describe, expect, test } from "bun:test";
import { buildConfig } from "./build-config";

describe("buildConfig", () => {
  test.each([45, 60])("a Blitz match of %i minutes changes its season's length and nothing else", async (minutes) => {
    const base = await buildConfig({ gameType: "blitz" });
    const asked = await buildConfig({ gameType: "blitz", durationMinutes: minutes });

    expect(asked).toEqual({ ...base, season: { ...base.season, durationSeconds: minutes * 60 } });
  });
});
