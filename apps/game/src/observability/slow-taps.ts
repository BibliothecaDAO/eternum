import { sharedWords } from "@bibliothecadao/types";
import type { SendStage } from "@bibliothecadao/eternum/game-client";
import { SLOW_TAP_PATH, SLOW_TAP_TEXT_LENGTH, type SlowTap } from "@realms-world/identity";

import { words } from "@/ui/design-system/kit/words";
import { isCoarsePointer } from "@/utils/pointer";
import { readClientActionRecords, timelineOf } from "./client-action-latency";
import { describeLongestScript, findLongFrameOverlapping, installLongFrameObserver } from "./long-frame-diagnostics";

const SLOW_TAP_MS = 1_000;
const SETTLE_MS = 1_000;
const ACTING_MS = 100;
const HELD_MS = 30_000;
const KEPT_TAPS = 32;
const CONTROL = ["button", "a", "input", "select", "textarea", "summary", "[contenteditable]"]
  .concat(["button", "tab", "switch", "option", "menuitem", "radio", "checkbox"].map((role) => `[role="${role}"]`))
  .join(", ");

type InteractionEntry = Pick<PerformanceEventTiming, "duration" | "processingEnd" | "processingStart" | "startTime"> & {
  interactionId?: number;
};

interface Tap {
  control: string;
  page: string;
  pressedAt: number;
  actedAt: number;
  interaction?: InteractionEntry;
  send?: { key: string; signedAt: number[] };
  isHeld?: boolean;
  isReported?: boolean;
}

const taps: Tap[] = [];
const sendingTaps = new Map<string, Tap>();
let actingTap: Tap | undefined;
let actingEnds: ReturnType<typeof setTimeout> | undefined;
let signingTap: Tap | undefined;

export function reportSlowTaps(): void {
  for (const press of ["pointerdown", "keydown"]) addEventListener(press, keepTap, { capture: true, passive: true });
  for (const act of ["pointerup", "click"]) addEventListener(act, actOnTap, { capture: true, passive: true });
  if (typeof PerformanceObserver === "undefined" || !PerformanceObserver.supportedEntryTypes?.includes("event")) return;
  installLongFrameObserver();
  new PerformanceObserver((list) =>
    (list.getEntries() as PerformanceEventTiming[]).forEach(keepSlowInteraction),
  ).observe({ type: "event", durationThreshold: SLOW_TAP_MS } as PerformanceObserverInit);
}

export function watchSend(key: string, stage: SendStage): void {
  if (stage === "command") return watchTappedSend(key);
  const tap = sendingTaps.get(key);
  if (stage === "nonce") signingTap = tap;
  if (!tap || stage !== "settled") return;
  if (signingTap === tap) signingTap = undefined;
  sendingTaps.delete(key);
  setTimeout(() => reportIfSlow(tap), SETTLE_MS);
}

export function holdTap(): () => void {
  const tap = actingTap;
  if (!tap) return () => undefined;
  tap.isHeld = true;
  setTimeout(() => {
    tap.isHeld = false;
    reportUnsent(tap);
  }, HELD_MS);
  return () => tap.isHeld && startActing(tap);
}

export function timeSigning<T extends { signer: { signTransaction: (...args: never[]) => Promise<unknown> } }>(
  account: T,
): T {
  const { signer } = account;
  const sign = signer.signTransaction.bind(signer);
  signer.signTransaction = async (...args) => {
    const signature = await sign(...args);
    signingTap?.send?.signedAt.push(performance.now());
    return signature;
  };
  return account;
}

function keepTap(event: Event): void {
  if (event instanceof KeyboardEvent && event.repeat) return;
  const pressedAt = event.timeStamp;
  const tap = { control: pressedName(event), page: pageOf(location.pathname), pressedAt, actedAt: pressedAt };
  taps.push(tap);
  taps.splice(0, Math.max(0, taps.length - KEPT_TAPS));
  startActing(tap);
}

function actOnTap({ timeStamp }: Event): void {
  const tap = taps.at(-1);
  if (!tap || tap.send) return;
  tap.actedAt = timeStamp;
  startActing(tap);
}

function startActing(tap: Tap): void {
  actingTap = tap;
  clearTimeout(actingEnds);
  actingEnds = setTimeout(() => (actingTap = undefined), ACTING_MS);
}

function watchTappedSend(key: string): void {
  const tap = actingTap;
  if (!tap || tap.send) return;
  tap.send = { key, signedAt: [] };
  sendingTaps.set(key, tap);
}

function keepSlowInteraction(entry: InteractionEntry): void {
  if (!entry.interactionId || entry.duration < SLOW_TAP_MS) return;
  const tap = taps.findLast(({ pressedAt }) => pressedAt <= entry.startTime);
  if (!tap) return;
  const isFirst = !tap.interaction;
  tap.interaction = tap.interaction ? slowestHandlerToLastPaint(tap.interaction, entry) : entry;
  if (isFirst) setTimeout(() => reportUnsent(tap), SETTLE_MS);
}

const slowestHandlerToLastPaint = (one: InteractionEntry, other: InteractionEntry): InteractionEntry => {
  const { startTime, processingStart, processingEnd } = handlingOf(other) > handlingOf(one) ? other : one;
  const paintedAt = Math.max(one.startTime + one.duration, other.startTime + other.duration);
  return { startTime, processingStart, processingEnd, duration: paintedAt - startTime };
};

const handlingOf = ({ processingStart, processingEnd }: InteractionEntry): number => processingEnd - processingStart;

function reportUnsent(tap: Tap): void {
  if (!tap.send && !tap.isHeld) reportIfSlow(tap);
}

function reportIfSlow(tap: Tap): void {
  const { control, page, actedAt, interaction, send } = tap;
  const startedAt = Math.min(actedAt, interaction?.startTime ?? actedAt);
  const sinceStart = (at: number) => Math.round(at - startedAt);
  const steps = [...interactionSteps(interaction), ...sendSteps(send)]
    .map(({ name, at }) => ({ name, ms: sinceStart(at) }))
    .sort((left, right) => left.ms - right.ms);
  const ms = steps.at(-1)?.ms ?? 0;
  if (ms < SLOW_TAP_MS || tap.isReported) return;
  tap.isReported = true;
  const slowTap: SlowTap = {
    control,
    page,
    touch: isCoarsePointer(),
    ms,
    steps,
    command: send && sentRecord(send.key)?.send?.stages[0]?.detail,
    script: interaction && longestScriptIn(interaction),
  };
  navigator.sendBeacon(SLOW_TAP_PATH, JSON.stringify(slowTap));
}

const interactionSteps = (interaction: Tap["interaction"]) =>
  interaction
    ? [
        { name: "handling", at: interaction.processingStart },
        { name: "handled", at: interaction.processingEnd },
        { name: "painted", at: interaction.startTime + interaction.duration },
      ]
    : [];

const sentRecord = (key: string) => readClientActionRecords().find(({ send }) => send?.key === key);

const sendSteps = (send: Tap["send"]) => {
  const record = send && sentRecord(send.key);
  if (!record) return [];
  return [
    ...timelineOf(record),
    ...send.signedAt.map((at, sign) => ({ name: sign === 0 ? "signed" : "signed-again", at })),
  ];
};

const longestScriptIn = ({ startTime, duration }: InteractionEntry): string | undefined => {
  const frame = findLongFrameOverlapping(startTime, startTime + duration);
  return frame ? describeLongestScript(frame.scripts).slice(-SLOW_TAP_TEXT_LENGTH) : undefined;
};

const pageOf = (pathname: string): string => {
  const [place = "", , , scene = ""] = pathname.split("/").filter(Boolean);
  return place === "g" ? `/g/${scene}` : `/${place}`;
};

const phrasesIn = (table: unknown): string[] => {
  if (typeof table === "string") return [table];
  return typeof table === "object" && table !== null ? Object.values(table).flatMap(phrasesIn) : [];
};
let phrases: Set<string> | undefined;
const isOurPhrase = (text: string): boolean =>
  (phrases ??= new Set(phrasesIn([words, sharedWords]).filter(Boolean))).has(text);

const textsOf = (element: Element): string[] => {
  const texts: string[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode.textContent!.trim());
  return texts;
};

const pressedName = (event: Event): string => {
  const target = event.target instanceof Element ? event.target : document.documentElement;
  const control = target.closest(CONTROL);
  if (!control && event instanceof KeyboardEvent) return [event.type, event.key].join(" ");
  const own = control && [control.getAttribute("aria-label") ?? "", ...textsOf(control)].find(isOurPhrase);
  const place = placeNameOf(control ?? target);
  return [own ?? (control ?? target).localName, ...(place ? [place] : [])].join(" in ").slice(0, SLOW_TAP_TEXT_LENGTH);
};

const placeNameOf = (control: Element): string | undefined => {
  for (let place = control.parentElement; place; place = place.parentElement) {
    const label = place.getAttribute("aria-label");
    if (label && isOurPhrase(label)) return label;
  }
  return undefined;
};
