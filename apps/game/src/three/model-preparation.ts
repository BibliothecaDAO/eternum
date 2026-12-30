/**
 * Model preparation in flight in this page: a model's files loading through the game's glTF loader, and its pipelines
 * compiling (pipeline-compiler). The entry waits for it to settle, so the shader builds of the models the opening view
 * asked for run behind the doorway, not in the first frames a player sees.
 */
let inFlight = 0;
let settleWaiters: Array<() => void> = [];
let started = 0;
let finished = 0;
let groundStands = false;
let programsReady = 0;
let firstPicturesDrawn = 0;
const listeners = new Set<() => void>();

/** Marks one load or compile started; the returned function ends it, once. */
export function beginModelPreparation(): () => void {
  inFlight += 1;
  started += 1;
  listeners.forEach((listener) => listener());
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    inFlight -= 1;
    finished += 1;
    listeners.forEach((listener) => listener());
    // Checked a task later: a load that hands its model to a compile, or a manager that compiles its models one after
    // another, is not read as done in between.
    if (inFlight === 0) setTimeout(releaseIfIdle, 0);
  };
}

/**
 * Resolves "settled" once no model load or compile is in flight, "timed-out" after `atMostMs`, so a load or compile
 * that never ends cannot hold its caller.
 */
export function whenModelPreparationSettles(
  atMostMs: number,
  afterWork: Promise<unknown> = Promise.resolve(),
): Promise<"settled" | "timed-out"> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve("timed-out"), atMostMs);
    const settle = () => {
      clearTimeout(timeout);
      resolve("settled");
    };
    const settleOnceIdle = () => (inFlight === 0 ? settle() : settleWaiters.push(settle));
    void afterWork.then(settleOnceIdle, settleOnceIdle);
  });
}

function releaseIfIdle(): void {
  if (inFlight > 0) return;
  const waiters = settleWaiters;
  settleWaiters = [];
  waiters.forEach((resolve) => resolve());
}

const LEAST_LOADS = { ground: 15, models: 20 };

const shareLoadedOf = (step: keyof typeof LEAST_LOADS): number => finished / Math.max(started, LEAST_LOADS[step]);

export function openingViewShare(): number {
  const ground = groundStands ? 1 : shareLoadedOf("ground");
  const modelsReady = programsReady > 0 ? 1 : shareLoadedOf("models");
  return (ground + (groundStands ? modelsReady : 0) + programsReady + firstPicturesDrawn) / 4;
}

export function beginOpeningView(): void {
  countLoadsAnew();
  groundStands = false;
  programsReady = 0;
  tellFirstPicturesDrawn(0);
}

export function tellGroundStands(): void {
  countLoadsAnew();
  groundStands = true;
  listeners.forEach((listener) => listener());
}

function countLoadsAnew(): void {
  started = inFlight;
  finished = 0;
}

export function tellProgramsReady(share: number): void {
  programsReady = share;
  listeners.forEach((listener) => listener());
}

export function tellFirstPicturesDrawn(share: number): void {
  firstPicturesDrawn = share;
  listeners.forEach((listener) => listener());
}

/** Calls `listener` as a load or compile starts or ends; returns the unsubscribe. */
export function subscribeModelPreparation(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
