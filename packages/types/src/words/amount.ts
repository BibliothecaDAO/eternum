import { RESOURCE_PRECISION, RESOURCE_PRECISION_BIGINT } from "../constants/utils";
import { formatCount, joinWords, type PluralForms } from "./count";
import { sharedWords } from "./table";
import { NUMBER_LOCALE, onLanguageChange } from "./language";
const ONE_PLACE = { maximumFractionDigits: 1 };
function formatters() {
  const exact = new Intl.NumberFormat(NUMBER_LOCALE, { maximumFractionDigits: 0 });
  const typed = new Intl.NumberFormat(NUMBER_LOCALE, { maximumFractionDigits: 9 });
  const compact = new Intl.NumberFormat(NUMBER_LOCALE, { notation: "compact", maximumFractionDigits: 1 });
  const dollars = new Intl.NumberFormat(NUMBER_LOCALE, { style: "currency", currency: "USD" });
  const signedExact = new Intl.NumberFormat(NUMBER_LOCALE, { maximumFractionDigits: 0, signDisplay: "always" });
  const signedCompact = new Intl.NumberFormat(NUMBER_LOCALE, {
    notation: "compact",
    maximumFractionDigits: 1,
    signDisplay: "always",
  });
  const THREE_FIGURES = {
    notation: "compact",
    maximumFractionDigits: 1,
    maximumSignificantDigits: 3,
    roundingPriority: "lessPrecision",
  } as const;
  const shortCompact = new Intl.NumberFormat(NUMBER_LOCALE, THREE_FIGURES);
  const signedShortCompact = new Intl.NumberFormat(NUMBER_LOCALE, { ...THREE_FIGURES, signDisplay: "always" });
  const groupedWhole = new Intl.NumberFormat(NUMBER_LOCALE);
  const SHORT_TOKEN_SCALES = [
    { at: 10n ** 12n, suffix: sharedWords.amount.trillions },
    { at: 10n ** 9n, suffix: sharedWords.amount.billions },
    { at: 10n ** 6n, suffix: sharedWords.amount.millions },
    { at: 10n ** 3n, suffix: sharedWords.amount.thousands },
  ] as const;
  const PAIR_PRECISIONS = Array.from(
    { length: 10 },
    (_, places) => new Intl.NumberFormat(NUMBER_LOCALE, { maximumFractionDigits: places }),
  );
  const tenths = new Intl.NumberFormat(NUMBER_LOCALE, ONE_PLACE);
  const ORDINAL = new Intl.PluralRules(NUMBER_LOCALE, { type: "ordinal" });
  const ORDINAL_ENDINGS: PluralForms = sharedWords.amount.ordinalEndings;
  const parts = typed.formatToParts(12345.6);
  const decimal = parts.find((part) => part.type === "decimal")!.value;
  const group = parts.find((part) => part.type === "group")?.value;
  const digit = group ? "[0-9" + group + "]" : "[0-9]";
  const wholePattern = new RegExp("[+-]?" + digit + "+");
  const numberPattern = new RegExp("[+-]?(?:" + digit + "+(?:[" + decimal + "][0-9]*)?|[" + decimal + "][0-9]+)");

  return {
    exact,
    typed,
    compact,
    dollars,
    signedExact,
    signedCompact,
    shortCompact,
    signedShortCompact,
    groupedWhole,
    SHORT_TOKEN_SCALES,
    PAIR_PRECISIONS,
    tenths,
    ORDINAL,
    ORDINAL_ENDINGS,
    decimal,
    group,
    wholePattern,
    numberPattern,
  };
}
let formats = formatters();
onLanguageChange(() => {
  formats = formatters();
});

/**
 * A known amount, exact while a player still counts it against a price ("1,250 labor") and compact past ten
 * thousand; one held but under a unit is "<1", so it never reads as nothing; an unknown one is "—", never zero.
 */
export const formatAmount = (value: number | undefined): string => {
  if (value === undefined) return sharedWords.unknown;
  if (isUnderUnit(value)) return underUnit(value);
  return Math.abs(value) < 10_000 ? formats.exact.format(value) : formats.compact.format(value);
};

export const formatFullAmount = (value: number | undefined): string => {
  if (value === undefined) return sharedWords.unknown;
  return isUnderUnit(value) ? underUnit(value) : formats.exact.format(value);
};
const isUnderUnit = (value: number) => value !== 0 && Math.abs(value) < 1;
const underUnit = (value: number) => (value < 0 ? "-<1" : "<1");

/**
 * A whole count, exact at any size ("10,000 wheat held", "12 donkeys"), a bigint past Number's range included: it rounds
 * to the unit, so never a price, a cost or anything a transaction moves; those are charges (formatCharge).
 */
export const formatExact = (value: number | bigint | undefined): string =>
  value === undefined ? sharedWords.unknown : formats.exact.format(value);

/**
 * A charge: a cost, a price, an order's amount and total, a swap's debit and credit, a fee, and a reward shown beside
 * them. Rounded, as a player reads it (owner, 10-20: "dont show exact charges"), and written as an amount held is, so a
 * cost and a balance read alike: whole from one ("28 wheat" for 28.15), compact past ten thousand ("12.4K"), and under
 * one "<1" (owner, 10-20: no decimals in a charge or reward), so a real charge never reads as nothing. The chain still
 * takes the exact charge; a short pair says more (formatHeldAgainst).
 */
export const formatCharge = (value: number | undefined): string => formatAmount(value);

/**
 * A gain: what a reward, a return or a preview adds, signed ("+12", "+12.4K"), rounded as an amount is. One under a
 * unit says so in words ("under 1"), never "+<1", which players read as nothing (25 October). A find is the exception:
 * under a unit it says no amount at all, by the story formatter's findGain (owner, 26 October). Every gain is written
 * here, never as "+" before an amount (lint-guards.mjs).
 */
export const formatGain = (value: number | undefined): string => {
  if (value === undefined) return sharedWords.unknown;
  if (value > 0 && value < 1) return sharedWords.amount.underOne;
  return Math.abs(value) < 10_000 ? formats.signedExact.format(value) : formats.signedCompact.format(value);
};

/**
 * A number in a chip or a pill, where room is short (owner, 26 October 2026, on "+1,000": "just put 1k instead of
 * 1000"): compact from a thousand ("1K", "13.9K"), whole below it, signed when it is a gain ("+1K"). Under a unit it
 * reads as an amount and a gain do ("<1", "under 1").
 */

export const formatShort = (value: number | undefined, { signed = false } = {}): string => {
  if (value === undefined) return sharedWords.unknown;
  if (Math.abs(value) >= 1_000) return (signed ? formats.signedShortCompact : formats.shortCompact).format(value);
  return signed ? formatGain(value) : formatAmount(value);
};

export const tokenBalanceFractionDigits = (whole: bigint): number => (whole === 0n ? 4 : 2);

export const formatTokenBalance = (exact: string): string => {
  const [whole = "0", fraction = ""] = exact.split(".");
  const units = BigInt(whole);
  const kept = fraction.slice(0, tokenBalanceFractionDigits(units)).replace(/0+$/, "");
  if (kept) return `${formats.groupedWhole.format(units)}${formats.decimal}${kept}`;
  return units === 0n && /[1-9]/.test(fraction) ? `<0${formats.decimal}0001` : formats.groupedWhole.format(units);
};

const shortToken = (exact: string, showsTenths: (tenths: bigint) => boolean): string => {
  const units = BigInt(exact.split(".")[0] || "0");
  const scale = formats.SHORT_TOKEN_SCALES.find(({ at }) => units >= at);
  if (!scale) return formatTokenBalance(exact);
  const tenths = (units * 10n) / scale.at;
  const fraction = showsTenths(tenths) ? tenths % 10n : 0n;
  return `${formats.groupedWhole.format(tenths / 10n)}${fraction ? `${formats.decimal}${fraction}` : ""}${scale.suffix}`;
};

export const formatTokenShort = (exact: string): string => shortToken(exact, () => true);

export const formatPurse = (exact: string): string => shortToken(exact, (tenths) => tenths < 100n);

/**
 * A chip's before and after ("1.2K → 1K"), each short, unless the two would read alike while they differ: a 10 LORDS
 * price from 1,240 is "1,240 → 1,230", never "1.2K → 1.2K", a change that reads as none.
 */
export const formatShortChange = (before: number | undefined, after: number | undefined): string => {
  const short = `${formatShort(before)} → ${formatShort(after)}`;
  const alike = before !== after && formatShort(before) === formatShort(after);
  return alike ? `${formatExact(before)} → ${formatExact(after)}` : short;
};

/**
 * An amount the chain holds at its resource precision, in the units a player reads, exact: 57.6 stays 57.6, so the one
 * rounding is the formatter's and every surface writes the same reward alike ("+58"). The one way from a scaled
 * amount to a number a player reads.
 */
export const scaledToUnits = (scaled: bigint): number =>
  Number(scaled / RESOURCE_PRECISION_BIGINT) + Number(scaled % RESOURCE_PRECISION_BIGINT) / RESOURCE_PRECISION;

/**
 * What is held against what is needed ("28 / 30", "Needs 15K labor, have 9,640"), both rounded as a charge reads, so the
 * pair reads as the comparison it is. Rounding never makes a covered pair read short; a short one it would write equal
 * ("28 / 28" for 28.10 of 28.15, "12.4K / 12.4K", "0.56 / 0.56") is written at the first precision that tells the two
 * apart ("28.1 / 28.2"), so a shortfall never reads as met. Unknown held is "—".
 */
export const formatHeldAgainst = (held: number | undefined, need: number): { held: string; need: string } => {
  const rounded = { held: formatCharge(held), need: formatCharge(need) };
  if (held === undefined || held >= need || rounded.held !== rounded.need) return rounded;
  const precise =
    formats.PAIR_PRECISIONS.find((writer) => writer.format(held) !== writer.format(need)) ?? formats.typed;
  return { held: precise.format(held), need: precise.format(need) };
};

/**
 * The number an amount field shows: what the player typed or set, exact to the resource's last unit ("1,234.5"), never
 * rounded, as the transaction will carry it.
 */
export const formatTypedNumber = (value: number): string => formats.typed.format(value);

export const typedNumberText = (text: string, { whole = false } = {}): string | undefined =>
  text.match(whole ? formats.wholePattern : formats.numberPattern)?.[0];

export const readTypedNumber = (text: string, { whole = false } = {}): number | null => {
  if (text.trim() === "") return null;
  const typed = typedNumberText(text, { whole });
  if (typed === undefined) return Number.NaN;
  const value = Number.parseFloat(
    (formats.group ? typed.replaceAll(formats.group, "") : typed).replace(formats.decimal, "."),
  );
  return whole ? Math.floor(value) : value;
};

const SIGN = (digits: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(NUMBER_LOCALE, { ...digits, signDisplay: "exceptZero" });
const WHOLE = { maximumFractionDigits: 0 };

const TWO_FIGURES = { maximumSignificantDigits: 2 };
/** Ten and up whole, one to ten with one place, below one two figures: as precise as the number is read. */
const figures = (magnitude: number) => (magnitude >= 10 ? WHOLE : magnitude >= 1 ? ONE_PLACE : TWO_FIGURES);

/**
 * A figure that is not an amount held, written as precisely as it is read: whole from ten, one place from one, two
 * figures below ("12", "2.5", "0.25"), signed when it is a change ("+2.5").
 */
export const formatFigure = (value: number | undefined, { signed = false } = {}): string => {
  if (value === undefined) return sharedWords.unknown;
  const digits = figures(Math.abs(value));
  return signed ? SIGN(digits).format(value) : new Intl.NumberFormat(NUMBER_LOCALE, digits).format(value);
};

export const formatToTheTenth = (value: number): string => formats.tenths.format(value);

/**
 * A share as a percent, from its fraction: whole from ten percent up, one place below ("45%", "2.5%"), signed when it is
 * a bonus or a malus ("+10%", "-5%").
 */
export const formatPercent = (
  fraction: number | undefined,
  { signed = false, maximumFractionDigits }: { signed?: boolean; maximumFractionDigits?: number } = {},
): string => {
  if (fraction === undefined) return sharedWords.unknown;
  const digits = Math.abs(fraction) >= 0.1 ? WHOLE : ONE_PLACE;
  const options = {
    maximumFractionDigits: maximumFractionDigits ?? digits.maximumFractionDigits,
    style: "percent",
  } as const;
  return (signed ? SIGN(options) : new Intl.NumberFormat(NUMBER_LOCALE, options)).format(fraction);
};

export const formatRate = (perSecond: number | undefined): string =>
  perSecond === undefined
    ? sharedWords.unknown
    : sharedWords.amount.perMinute(formatFigure(perSecond * 60, { signed: true }));

/** A place in a ranking: "1st", "2nd", "23rd", "11th". */
export const formatOrdinal = (place: number | undefined): string =>
  place === undefined
    ? sharedWords.unknown
    : `${formats.exact.format(place)}${formats.ORDINAL_ENDINGS[formats.ORDINAL.select(place)] ?? formats.ORDINAL_ENDINGS.other}`;

/** Points, always exact: a player counts them to the unit against the one above. "1 point", "1,250 points". */
export const formatPoints = (points: number | undefined): string =>
  points === undefined
    ? joinWords([sharedWords.unknown, sharedWords.points.other])
    : formatCount(points, sharedWords.points);

/** A count read off the chain or a holding's metadata, written whole: unknown or below zero is none. */
const wholeCount = (value: number) => formats.exact.format(Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0);

/**
 * A realm's population, the one way every screen writes it, Blitz's and Frontier's alike: what its buildings take of
 * all it can hold, "5/6". Never what is free; a shortfall says that in its own line.
 */
export const formatPopulation = (used: number, capacity: number): string =>
  `${wholeCount(used)}/${wholeCount(capacity)}`;

/** The same in words, on a hover or in a line: "Population 5 of 6". */
export const formatPopulationInWords = (used: number, capacity: number): string =>
  sharedWords.amount.population(wholeCount(used), wholeCount(capacity));

export const formatDollars = (cents: number): string => formats.dollars.format(cents / 100);
