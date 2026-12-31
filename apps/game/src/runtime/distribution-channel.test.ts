import { afterEach, describe, expect, it, vi } from "vitest";

import { decodeFirstTouch } from "@realms-world/identity";
import androidManifest from "../../../android/twa-manifest.json";
import { resolveDistributionChannel, type LaunchSigns } from "./distribution-channel";

const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36";

/** One browser tab: its session storage outlives a reload, not a new launch. */
const tab = () => {
  const stored = new Map<string, string>();
  return {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  };
};

const page = (signs: Partial<LaunchSigns>): LaunchSigns => ({
  userAgent: CHROME_ANDROID,
  search: "",
  referrer: "",
  session: tab(),
  host: "play.realms.party",
  browser: tab(),
  now: 1_700_000_000_000,
  ...signs,
});

describe("resolveDistributionChannel", () => {
  it.each(Object.values(androidManifest.distributions))(
    "agrees with the Android launcher for $packageId",
    ({ packageId, channel }) => {
      expect(resolveDistributionChannel(page({ search: `?channel=${channel}` }))).toBe(channel);
      expect(resolveDistributionChannel(page({ referrer: `android-app://${packageId}/` }))).toBe(channel);
    },
  );

  it("reads a browser with no app's sign as the web", () => {
    expect(resolveDistributionChannel(page({}))).toBe("web");
    expect(resolveDistributionChannel(page({ userAgent: SAFARI, search: "?channel=web" }))).toBe("web");
    expect(resolveDistributionChannel(page({ referrer: "https://play.realms.party/" }))).toBe("web");
  });

  it("reads the iOS shell's user agent as the App Store app", () => {
    expect(resolveDistributionChannel(page({ userAgent: `${SAFARI} RealmsApp/ios` }))).toBe("app-store");
  });

  it("reads the Android app's launch, by its address or its referrer, as the Play app", () => {
    expect(resolveDistributionChannel(page({ search: "?channel=play" }))).toBe("play");
    expect(resolveDistributionChannel(page({ search: "?rendererMode=webgpu-auto&channel=play" }))).toBe("play");
    expect(resolveDistributionChannel(page({ referrer: "android-app://party.realms.play/" }))).toBe("play");
  });

  it.each([
    ["desktop", { userAgent: "Chrome RealmsDesktop/1" }],
    ["desktop", { search: "?channel=desktop" }],
    ["android-apk", { referrer: "android-app://party.realms.direct/path" }],
    ["android-apk", { search: "?channel=android-apk" }],
  ] as const)("keeps %s after launch with %o", (channel, signs) => {
    const session = tab();
    expect(resolveDistributionChannel(page({ ...signs, session }))).toBe(channel);
    expect(resolveDistributionChannel(page({ session }))).toBe(channel);
  });

  it.each([
    "android-app://party.realms.play.fake/",
    "android-app://party.realms.play@other/",
    "android-app://party.realms.direct:123/",
    "https://party.realms.play/",
  ])("ignores an unrelated referrer %s", (referrer) => {
    expect(resolveDistributionChannel(page({ referrer }))).toBe("web");
  });

  it.each(["desktop", "android-apk", "web"])("never unlocks a store launch with channel=%s", (channel) => {
    const search = `?channel=${channel}`;
    const session = tab();
    expect(resolveDistributionChannel(page({ session, search, referrer: "android-app://party.realms.play" }))).toBe(
      "play",
    );
    expect(resolveDistributionChannel(page({ session, search, userAgent: "RealmsDesktop/1" }))).toBe("play");
    expect(resolveDistributionChannel(page({ search: search + "&channel=play" }))).toBe("play");
    expect(resolveDistributionChannel(page({ session, search, userAgent: "RealmsApp/ios" }))).toBe("app-store");
    expect(resolveDistributionChannel(page({ session, search, referrer: "android-app://party.realms.direct" }))).toBe(
      "app-store",
    );
  });

  it("puts the iOS user agent before any Android sign", () => {
    const session = tab();
    resolveDistributionChannel(page({ search: "?channel=play", session }));
    expect(
      resolveDistributionChannel(
        page({
          userAgent: `${SAFARI} RealmsApp/ios`,
          search: "?channel=play",
          referrer: "android-app://party.realms.play/",
          session,
        }),
      ),
    ).toBe("app-store");
  });

  it("keeps the Android app's launch for the session: a later page or a reload carries no sign", () => {
    const session = tab();
    expect(resolveDistributionChannel(page({ search: "?channel=play", session }))).toBe("play");
    expect(resolveDistributionChannel(page({ session }))).toBe("play");
    expect(resolveDistributionChannel(page({ search: "?spectate=true", session }))).toBe("play");
  });

  it("reads a cold relaunch from its own launch, never from an earlier session", () => {
    // The app's relaunch opens its start address again, in a new session.
    expect(resolveDistributionChannel(page({ search: "?channel=play", session: tab() }))).toBe("play");
    expect(resolveDistributionChannel(page({ referrer: "android-app://party.realms.play/", session: tab() }))).toBe(
      "play",
    );
    // The same phone's browser, in its own session, is the web.
    expect(resolveDistributionChannel(page({ session: tab() }))).toBe("web");
    // The iOS shell says so on every launch.
    expect(resolveDistributionChannel(page({ userAgent: `${SAFARI} RealmsApp/ios`, session: tab() }))).toBe(
      "app-store",
    );
  });

  it("still reads the launch page where session storage is refused", () => {
    const refusing = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(resolveDistributionChannel(page({ search: "?channel=play", session: refusing }))).toBe("play");
    expect(resolveDistributionChannel(page({ session: refusing }))).toBe("web");
    expect(resolveDistributionChannel(page({ search: "?channel=play", session: null }))).toBe("play");
  });
});

describe("the page's channel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    window.history.replaceState(null, "", "/");
    sessionStorage.clear();
    localStorage.clear();
    Reflect.deleteProperty(document, "referrer");
  });

  /** The module as a page boots it, from the page's own signs. */
  const boot = async (userAgent: string, path = "/") => {
    vi.resetModules();
    vi.stubGlobal("navigator", { userAgent });
    window.history.replaceState(null, "", path);
    return import("./distribution-channel");
  };

  const touchAt = async (path: string, referrer = "") => {
    Object.defineProperty(document, "referrer", { value: referrer, configurable: true });
    return decodeFirstTouch((await boot(CHROME_ANDROID, path)).firstTouch());
  };

  it("is read once, at boot: the launch's address leaving later changes nothing", async () => {
    const page = await boot(CHROME_ANDROID, "/?channel=play");
    expect(page.distributionChannel()).toBe("play");
    window.history.replaceState(null, "", "/play");
    sessionStorage.clear();
    expect(page.distributionChannel()).toBe("play");
  });

  it("keeps the referrer's host alone, never its path or query", async () => {
    expect((await touchAt("/", "https://t.co/AbC123?amp=1"))?.referrerHost).toBe("t.co");
    localStorage.clear();
    expect((await touchAt("/", "https://www.google.com/search?q=realms"))?.referrerHost).toBe("www.google.com");
  });

  it("keeps no referrer for the site itself, a referrer-less open or one it cannot read", async () => {
    expect((await touchAt("/", `${location.origin}/s/abc?via=x`))?.referrerHost).toBeNull();
    localStorage.clear();
    expect((await touchAt("/", ""))?.referrerHost).toBeNull();
    localStorage.clear();
    expect((await touchAt("/", "not an address"))?.referrerHost).toBeNull();
  });

  it("keeps the launch's campaign tags, each cut to 40 characters, and its channel", async () => {
    const campaign = "c".repeat(60);
    const path = `/?utm_source=x&utm_medium=post&utm_campaign=${campaign}&via=system&channel=play&code=7`;
    expect(await touchAt(path)).toMatchObject({
      referrerHost: null,
      tags: { utm_source: "x", utm_medium: "post", utm_campaign: campaign.slice(0, 40), via: "system" },
      channel: "play",
    });
  });

  it("replaces a kept value it cannot send, and still answers where the browser refuses storage", async () => {
    localStorage.setItem("realms:first-touch", "channel=web&at=1&ip=192.0.2.1");
    expect((await touchAt("/?utm_source=x"))?.tags).toEqual({ utm_source: "x" });
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
    });
    expect((await touchAt("/?utm_source=discord"))?.tags).toEqual({ utm_source: "discord" });
  });

  it("keeps the first touch at boot, so a later page of the same browser sends the first launch's", async () => {
    const first = await boot(CHROME_ANDROID, "/?utm_source=test-ft&utm_campaign=s1-check");
    const kept = first.firstTouch();
    window.history.replaceState(null, "", "/play");
    expect(decodeFirstTouch(kept)?.tags).toEqual({ utm_source: "test-ft", utm_campaign: "s1-check" });
    expect(first.firstTouch()).toBe(kept);
    const later = await boot(CHROME_ANDROID, "/?utm_source=other");
    expect(later.firstTouch()).toBe(kept);
  });

  it.each(["desktop", "android-apk"])("keeps the first %s attribution when Play closes checkout", async (channel) => {
    const first = await touchAt(`/?channel=${channel}`);
    expect(first?.channel).toBe(channel);
    const play = await boot(CHROME_ANDROID, "/?channel=play");
    expect(play.allowsWebCheckout()).toBe(false);
    expect(decodeFirstTouch(play.firstTouch())).toEqual(first);
  });

  it.each([
    ["web", CHROME_ANDROID, true, true],
    ["desktop", CHROME_ANDROID, true, true],
    ["android-apk", CHROME_ANDROID, true, true],
    ["play", CHROME_ANDROID, false, true],
    ["app-store", `${SAFARI} RealmsApp/ios`, false, false],
  ] as const)("applies the %s policy", async (channel, agent, checkout, signIn) => {
    const client = await boot(agent, `/?channel=${channel}`);
    expect(client.distributionChannel()).toBe(channel);
    expect(client.allowsWebCheckout()).toBe(checkout);
    expect(client.opensThirdPartySignIn()).toBe(signIn);
  });
});
