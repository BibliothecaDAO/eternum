interface Held<Asset> {
  asset: Asset;
  holders: number;
}

export interface Share<Asset> {
  asset: Asset;
  release(): void;
}

export function sharedByKey<Key, Asset>(make: (key: Key) => Asset, letGo: (asset: Asset) => void) {
  const held = new Map<Key, Held<Asset>>();
  return (key: Key): Share<Asset> => {
    const one = held.get(key) ?? { asset: make(key), holders: 0 };
    one.holders += 1;
    held.set(key, one);
    let released = false;
    return {
      asset: one.asset,
      release: () => {
        if (released) return;
        released = true;
        one.holders -= 1;
        if (one.holders > 0) return;
        held.delete(key);
        letGo(one.asset);
      },
    };
  };
}
