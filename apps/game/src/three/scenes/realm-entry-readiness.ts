import { settledWithinVisibleTime } from "./visible-time-limit";

const REALM_PRESENTATION_LIMIT_MS = 120_000;

export async function enterRealmView(input: {
  presentation: Promise<void>;
  isEntered: () => boolean;
  markRealmReady: () => void;
}): Promise<void> {
  await settledWithinVisibleTime(input.presentation, REALM_PRESENTATION_LIMIT_MS, "The realm view's grid");
  if (input.isEntered()) input.markRealmReady();
}
