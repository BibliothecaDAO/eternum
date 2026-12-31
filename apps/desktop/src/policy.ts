import { APP_ADDRESS, DOCS_ADDRESS, STAGING_ORIGIN } from "../../game/src/config/app-address";

export const channel = "desktop";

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

const browserOrigins = new Set([
  "https://accounts.google.com",
  "https://appleid.apple.com",
  "https://discord.com",
  "https://twitter.com",
  "https://x.com",
  DOCS_ADDRESS,
  "https://realms.world",
  "https://realms.market",
]);

export function navigation(target: unknown, origin: string) {
  if (typeof target !== "string") return "deny";
  const url = URL.parse(target);
  if (!url || url.username || url.password || !["http:", "https:"].includes(url.protocol)) return "deny";
  if (url.origin === origin) return "game";
  return browserOrigins.has(url.origin) ? "browser" : "deny";
}

export function isReturn(target: string) {
  return target === "realms://return";
}

export function userAgent(base: string, version: string) {
  return `${base} RealmsDesktop/${version}`;
}
