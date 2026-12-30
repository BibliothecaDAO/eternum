import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";

export function keepLastReading<Asked extends readonly unknown[], Read>(
  read: (store: NativeFactStore, ...asked: Asked) => Read,
): (store: NativeFactStore, ...asked: Asked) => Read {
  const lastOf = new WeakMap<NativeFactStore, { revision: number; asked: Asked; read: Read }>();
  return (store, ...asked) => {
    const revision = store.getRevision();
    const last = lastOf.get(store);
    if (last && last.revision === revision && last.asked.every((value, index) => Object.is(value, asked[index])))
      return last.read;
    const next = read(store, ...asked);
    lastOf.set(store, { revision, asked, read: next });
    return next;
  };
}
