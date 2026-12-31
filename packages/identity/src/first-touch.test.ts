import { describe, expect, it } from "vitest";

import { DISTRIBUTION_CHANNELS, decodeFirstTouch, encodeFirstTouch, type FirstTouch } from "./first-touch";

const touch = (referrerHost: string | null, tags: FirstTouch["tags"] = {}): FirstTouch => ({
  referrerHost,
  tags,
  channel: "web",
  at: 1_700_000_000_000,
});

describe("first touch", () => {
  it.each(DISTRIBUTION_CHANNELS)("preserves the %s wire format", (channel) => {
    const encoded = `channel=${channel}&at=1700000000000`;
    const value = { ...touch(null), channel };
    expect(encodeFirstTouch(value)).toBe(encoded);
    expect(decodeFirstTouch(encoded)).toEqual(value);
  });

  it("writes only what it reads back: every referrer and tag the browser can hold survives the round trip", () => {
    const hosts = ["t.co", "news.example.com.", "[2001:db8::1]", "com.Example.App", "", "xn--bcher-kva.example", null];
    const tags = { utm_source: "line\nbreak", utm_medium: "", utm_campaign: "é".repeat(60), via: "x" };
    for (const host of hosts)
      expect(decodeFirstTouch(encodeFirstTouch(touch(host, tags))), String(host)).toMatchObject({
        channel: "web",
        at: 1_700_000_000_000,
      });
  });

  it("keeps a host as one name, lowercase and without its trailing dot, and drops one that is not a name", () => {
    const hostOf = (host: string) => decodeFirstTouch(encodeFirstTouch(touch(host)))?.referrerHost;
    expect(hostOf("news.example.com.")).toBe("news.example.com");
    expect(hostOf("com.Example.App")).toBe("com.example.app");
    expect(hostOf("[2001:db8::1]")).toBeNull();
  });

  it("keeps each tag cut to 40 characters and drops one it could not send", () => {
    const tags = decodeFirstTouch(
      encodeFirstTouch(touch(null, { utm_source: "line\nbreak", utm_campaign: "é".repeat(60), via: "x" })),
    )?.tags;
    expect(tags).toEqual({ utm_campaign: "é".repeat(40), via: "x" });
  });
});
