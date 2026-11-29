import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { runsServiceWorker } from "./browser-capabilities";
import { workerRequest } from "./worker-request";

type UpdateReady = (takeOver: () => void) => void;
class UpdateError extends Data.TaggedError("UpdateError")<{ message: string; cause?: unknown }> {}

/** Offers each different release once. Only the accepting page chooses when to reload. */
export function registerGameServiceWorker(runningRelease: string, onUpdateReady: UpdateReady): () => void {
  if (!runsServiceWorker()) return () => {};
  const lifecycle = Effect.gen(function* () {
    const registration = yield* Effect.tryPromise({
      try: () => navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }),
      catch: (cause) => new UpdateError({ message: "Worker registration failed", cause }),
    });
    const offerUpdate = createUpdateOffer(registration, runningRelease, onUpdateReady);
    yield* Effect.forkScoped(observeInstallations(registration).pipe(Stream.runForEach(() => offerUpdate)));
    yield* Effect.forkScoped(
      Stream.fromEventListener(window, "focus").pipe(
        Stream.runForEach(() => checkForUpdate(registration, offerUpdate)),
      ),
    );
    yield* Effect.never;
  });
  return Effect.runCallback(
    Effect.scoped(lifecycle).pipe(Effect.catch((error) => Effect.sync(() => reportRegistrationFailure(error)))),
  );
}

function createUpdateOffer(
  registration: ServiceWorkerRegistration,
  runningRelease: string,
  onUpdateReady: UpdateReady,
): Effect.Effect<void> {
  let consideredWorker: ServiceWorker | null = null;
  return Effect.gen(function* () {
    const waiting = registration.active ? registration.waiting : null;
    if (!waiting || waiting === consideredWorker) return;
    consideredWorker = waiting;
    yield* workerRequest(
      waiting,
      { type: "RELEASE" },
      Schema.NullOr(Schema.String),
      3_000,
      "Worker release query timed out",
    ).pipe(
      Effect.tap((release) =>
        Effect.sync(() => {
          if (registration.waiting === waiting && release !== runningRelease) {
            onUpdateReady(() => registration.waiting?.postMessage({ type: "SKIP_WAITING" }));
          }
        }),
      ),
      Effect.catch((error) =>
        Effect.sync(() => {
          if (consideredWorker === waiting) consideredWorker = null;
          reportRegistrationFailure(error);
        }),
      ),
    );
  });
}

function observeInstallations(registration: ServiceWorkerRegistration): Stream.Stream<unknown> {
  return Stream.merge(Stream.make(null), Stream.fromEventListener(registration, "updatefound")).pipe(
    Stream.switchMap(() =>
      registration.installing
        ? Stream.merge(Stream.make(null), Stream.fromEventListener(registration.installing, "statechange"))
        : Stream.make(null),
    ),
  );
}

function checkForUpdate(
  registration: ServiceWorkerRegistration,
  offerUpdate: Effect.Effect<void>,
): Effect.Effect<void> {
  if (!navigator.onLine) return Effect.void;
  return Effect.tryPromise({
    try: () => registration.update(),
    catch: (cause) => new UpdateError({ message: "Worker update check failed", cause }),
  }).pipe(
    Effect.andThen(offerUpdate),
    Effect.catch((error) => Effect.sync(() => reportRegistrationFailure(error))),
  );
}

function reportRegistrationFailure(error: unknown): void {
  console.error("pwa_registration_failed", error);
}
