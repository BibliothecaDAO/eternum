import type { NativeModelName } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore } from "./native-fact-store";

export type Known<T> =
  | { readonly known: T; readonly unknown?: never }
  | { readonly known?: never; readonly unknown: string };

export function presentOrKnownAbsent(
  store: Pick<NativeFactStore, "absenceKnown">,
  model: NativeModelName,
  present: unknown,
  scope: Record<string, unknown>,
): Known<{ present: boolean }> {
  if (present) return { known: { present: true } };
  const absence = store.absenceKnown(model, scope);
  return absence.known ? { known: { present: false } } : { unknown: absence.unknown };
}
