import { expect, it } from "vitest";

it("refuses at once a server outside this machine", async () => {
  await expect(fetch("https://herald.test/games")).rejects.toThrow("a test reads no outside server");
});
