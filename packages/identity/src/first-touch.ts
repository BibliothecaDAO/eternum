export const DISTRIBUTION_CHANNELS = ["web", "desktop", "android-apk", "play", "app-store"] as const;
export type DistributionChannel = (typeof DISTRIBUTION_CHANNELS)[number];

export const FIRST_TOUCH_HEADER = "x-realms-first-touch";
export const FIRST_TOUCH_TAGS = ["utm_source", "utm_medium", "utm_campaign", "via"] as const;
export type FirstTouchTag = (typeof FIRST_TOUCH_TAGS)[number];

export interface FirstTouch {
  referrerHost: string | null;
  tags: Partial<Record<FirstTouchTag, string>>;
  channel: DistributionChannel;
  at: number;
}

const REFERRER_HOST = "referrer_host";
const CHANNEL = "channel";
const AT = "at";
const KEYS: readonly string[] = [REFERRER_HOST, ...FIRST_TOUCH_TAGS, CHANNEL, AT];
const TAG_LENGTH = 40;
const HOST = /^(?=.{1,253}$)[a-z0-9-]+(\.[a-z0-9-]+)*$/;
const SENDABLE = /^[\x21-\x7e]*$/;
const MILLISECONDS = /^[1-9]\d{0,14}$/;
const CONTROL = /\p{Cc}/u;

export const encodeFirstTouch = ({ referrerHost, tags, channel, at }: FirstTouch): string =>
  new URLSearchParams([
    ...keptHost(referrerHost),
    ...FIRST_TOUCH_TAGS.flatMap((tag) => keptTag(tag, tags[tag])),
    [CHANNEL, channel],
    [AT, String(at)],
  ]).toString();

export const decodeFirstTouch = (value: string): FirstTouch | null => {
  if (!SENDABLE.test(value)) return null;
  const fields = new URLSearchParams(value);
  if (!hasOnlyKnownKeysOnce(fields)) return null;
  const channel = DISTRIBUTION_CHANNELS.find((known) => known === fields.get(CHANNEL));
  const at = fields.get(AT);
  const referrerHost = fields.get(REFERRER_HOST);
  const tags = Object.fromEntries(FIRST_TOUCH_TAGS.flatMap((tag) => presentTag(tag, fields.get(tag))));
  const valid =
    channel !== undefined &&
    at !== null &&
    MILLISECONDS.test(at) &&
    (referrerHost === null || HOST.test(referrerHost)) &&
    Object.values(tags).every(isTag);
  return valid ? { referrerHost, tags, channel, at: Number(at) } : null;
};

const keptHost = (host: string | null): [string, string][] => {
  const normal = host?.toLowerCase().replace(/\.$/, "");
  return normal !== undefined && HOST.test(normal) ? [[REFERRER_HOST, normal]] : [];
};

const keptTag = (tag: FirstTouchTag, value: string | undefined): [string, string][] => {
  const cut = value?.slice(0, TAG_LENGTH);
  return cut !== undefined && isTag(cut) ? [[tag, cut]] : [];
};

const presentTag = (tag: FirstTouchTag, value: string | null): [FirstTouchTag, string][] =>
  value === null ? [] : [[tag, value]];

const hasOnlyKnownKeysOnce = (fields: URLSearchParams) => {
  const keys = [...fields.keys()];
  return new Set(keys).size === keys.length && keys.every((key) => KEYS.includes(key));
};

const isTag = (value: string) => value.length > 0 && value.length <= TAG_LENGTH && !CONTROL.test(value);
