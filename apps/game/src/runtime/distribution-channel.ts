import {
  decodeFirstTouch,
  DISTRIBUTION_CHANNELS,
  encodeFirstTouch,
  FIRST_TOUCH_TAGS,
  type DistributionChannel,
  type FirstTouch,
} from "@realms-world/identity";

import androidManifest from "../../../android/twa-manifest.json";

const policy: Record<DistributionChannel, { allowsWebCheckout: boolean; opensThirdPartySignIn: boolean }> = {
  web: { allowsWebCheckout: true, opensThirdPartySignIn: true },
  desktop: { allowsWebCheckout: true, opensThirdPartySignIn: true },
  "android-apk": { allowsWebCheckout: true, opensThirdPartySignIn: true },
  play: { allowsWebCheckout: false, opensThirdPartySignIn: true },
  "app-store": { allowsWebCheckout: false, opensThirdPartySignIn: false },
};

export interface LaunchSigns {
  userAgent: string;
  search: string;
  referrer: string;
  session: Pick<Storage, "getItem" | "setItem"> | null;
  host: string;
  browser: Pick<Storage, "getItem" | "setItem"> | null;
  now: number;
}

const SESSION_KEY = "realms:distribution-channel";
const FIRST_TOUCH_KEY = "realms:first-touch";

interface Launch {
  channel: DistributionChannel;
  firstTouch: string;
}

const resolveLaunch = (signs: LaunchSigns): Launch => {
  const channel = resolveDistributionChannel(signs);
  const kept = readKept(signs.browser);
  return { channel, firstTouch: kept ?? keepFirstTouch(signs.browser, encodeFirstTouch(firstTouchOf(signs, channel))) };
};

export const resolveDistributionChannel = (signs: LaunchSigns): DistributionChannel => {
  const stored = readSession(signs.session);
  const channel = launchChannel(signs, stored);
  if (channel !== "web" && channel !== stored) rememberLaunch(signs.session, channel);
  return channel;
};

const launchChannel = ({ userAgent, search, referrer }: LaunchSigns, stored: string | null): DistributionChannel => {
  if (userAgent.includes("RealmsApp/ios") || stored === "app-store") return "app-store";
  const app = parseUrl(referrer);
  const android = app?.protocol === "android-app:" ? app.host : null;
  const channels = new URLSearchParams(search).getAll("channel");
  if (stored === "play" || android === androidManifest.distributions.play.packageId || channels.includes("play"))
    return "play";
  if (android === androidManifest.distributions.direct.packageId) return "android-apk";
  if (userAgent.includes("RealmsDesktop/")) return "desktop";
  const [query] = channels;
  if (query === "desktop" || query === "android-apk") return query;
  return DISTRIBUTION_CHANNELS.find((channel) => channel === stored) ?? "web";
};

const firstTouchOf = (signs: LaunchSigns, channel: DistributionChannel): FirstTouch => {
  const query = new URLSearchParams(signs.search);
  const tags = Object.fromEntries(FIRST_TOUCH_TAGS.map((tag) => [tag, query.get(tag) ?? undefined]));
  return { referrerHost: referrerHostOf(signs), tags, channel, at: signs.now };
};

const referrerHostOf = ({ referrer, host }: LaunchSigns): string | null => {
  const referrerHost = parseUrl(referrer)?.hostname ?? "";
  return referrerHost === "" || referrerHost === host ? null : referrerHost;
};

const parseUrl = (address: string) => {
  try {
    return new URL(address);
  } catch {
    return null;
  }
};

const readKept = (browser: LaunchSigns["browser"]): string | null => {
  try {
    const kept = browser?.getItem(FIRST_TOUCH_KEY) ?? null;
    return kept !== null && decodeFirstTouch(kept) !== null ? kept : null;
  } catch {
    return null;
  }
};

const keepFirstTouch = (browser: LaunchSigns["browser"], firstTouch: string): string => {
  try {
    browser?.setItem(FIRST_TOUCH_KEY, firstTouch);
    return firstTouch;
  } catch {
    return firstTouch;
  }
};

const rememberLaunch = (session: LaunchSigns["session"], channel: DistributionChannel) => {
  try {
    session?.setItem(SESSION_KEY, channel);
  } catch {
    // Without session storage the launch page is still the app's; a later page reads as the web.
  }
};

const readSession = (session: LaunchSigns["session"]) => {
  try {
    return session?.getItem(SESSION_KEY) ?? null;
  } catch {
    return null;
  }
};

const readPageSigns = (): LaunchSigns => ({
  userAgent: navigator.userAgent,
  search: location.search,
  referrer: document.referrer,
  session: readStorage(() => sessionStorage),
  host: location.hostname,
  browser: readStorage(() => localStorage),
  now: Date.now(),
});

/** Safari refuses session storage in some private modes by throwing on access. */
const readStorage = (storage: () => Storage) => {
  try {
    return storage();
  } catch {
    return null;
  }
};

let launch: Launch | null = null;

const readLaunch = (): Launch => (launch ??= resolveLaunch(readPageSigns()));

/**
 * The channel this page was launched in, read once, at the first ask: main.tsx asks at boot, before the launch's address
 * can leave with a navigation.
 */
export const distributionChannel = (): DistributionChannel => readLaunch().channel;

export const firstTouch = (): string => readLaunch().firstTouch;

export const opensThirdPartySignIn = (): boolean => policy[distributionChannel()].opensThirdPartySignIn;

export const allowsWebCheckout = (): boolean => policy[distributionChannel()].allowsWebCheckout;
