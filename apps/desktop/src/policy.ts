import { APP_ADDRESS, isRealmsSite, SOCIAL_SHARE_LINK, STAGING_ORIGIN } from "../../game/src/config/app-address";
import { channel } from "./bridge";

export function entryUrl(args: string[], override?: string): URL {
  const target = override ?? (args.includes("--dev") ? STAGING_ORIGIN : APP_ADDRESS);
  const local = args.includes("--local") && /^(http:\/\/localhost|https:\/\/127\.0\.0\.1):\d+\/?$/.test(target);
  const url = new URL(target);
  if (!local && ![APP_ADDRESS, STAGING_ORIGIN].some((origin) => target === origin || target === origin + "/")) {
    throw new Error("Unapproved desktop origin");
  }
  url.searchParams.set("channel", channel);
  return url;
}

const { COMMUNITY }: { COMMUNITY: { href: string }[] } = require("../../game/src/shell/community");
export const communityLinks = COMMUNITY.map(({ href }) => href);

const browserOrigins = new Set([
  "https://accounts.google.com",
  "https://appleid.apple.com",
  "https://discord.com",
  "https://twitter.com",
  "https://x.com",
  "https://bramble.fi",
  "https://app.avnu.fi",
  "https://voyager.online",
]);

export function navigation(target: unknown, origin: string) {
  if (typeof target !== "string") return "deny";
  const url = URL.parse(target);
  if (!url || url.username || url.password || !["http:", "https:"].includes(url.protocol)) return "deny";
  if (url.origin === origin) return "game";
  if (url.protocol !== "https:" || url.port) return "deny";
  if (isRealmsSite(url) || browserOrigins.has(url.origin) || url.href === SOCIAL_SHARE_LINK) return "browser";
  return communityLinks.some((link) => url.href === link || url.href.startsWith(link + "/")) ? "browser" : "deny";
}

export function isReturn(target: string) {
  return target === "realms://return";
}

export function userAgent(base: string, version: string) {
  return `${base} RealmsDesktop/${version}`;
}

export function allowsPermission(permission: string, requester: string, origin: string) {
  return permission === "clipboard-sanitized-write" && navigation(requester, origin) === "game";
}
