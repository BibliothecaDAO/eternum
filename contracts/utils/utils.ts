import madaraSeasonAddresses from "../../contracts/common/addresses/madara.json";

/**
 * Interface representing season contract addresses and resources
 * @interface SeasonAddresses
 */
export interface SeasonAddresses {
  "Collectibles: Realms: Loot Chest": string;
  "Collectibles: Realms: Cosmetic Items": string;
  /** Canonical loot chest contract key. */
  lootChests?: string;
  /** Canonical elite invite contract key. */
  eliteInvite?: string;
  /** Canonical cosmetics contract key. */
  cosmetics?: string;
  "Collectibles: Timelock Maker": string;
  "Collectibles: Realms: Elite Invite": string;
  /** Class hash of the collectibles ERC721 contract */
  collectiblesClassHash?: string;
  /** Address of the village pass contract */
  villagePass: string;
  /** Address of the season pass contract */
  seasonPass: string;
  /** Address of the realms contract */
  realms: string;
  /** Address of the LORDS token contract */
  lords: string;
  /** Address of the STRK token contract */
  strk: string;
  /** Address whose balance funds factory game deployment. */
  factoryDeployer?: string;
  /** Each resource's id and token contract, by the resource's name. */
  resources: Record<string, [resourceId: number, address: string]>;
  /** Address of the marketplace contract */
  marketplace: string;
  /** Address of the cosmetics claim contract */
  cosmeticsClaim: string;
  /** Address of the MMR token contract */
  mmrToken: string;
}

export const getSeasonAddresses = (): SeasonAddresses => requireAddressTable(madaraSeasonAddresses);

const REQUIRED_ADDRESS_KEYS = ["strk", "factoryDeployer"] as const;
const KNOWN_ADDRESS_KEYS = new Set([
  "Collectibles: Realms: Loot Chest",
  "Collectibles: Realms: Cosmetic Items",
  "Collectibles: Timelock Maker",
  "Collectibles: Realms: Elite Invite",
  "collectiblesClassHash",
  "villagePass",
  "seasonPass",
  "realms",
  "lords",
  "strk",
  "factoryDeployer",
  "resources",
  "marketplace",
  "cosmeticsClaim",
  "mmrToken",
  "lootChests",
  "eliteInvite",
  "cosmetics",
]);

function requireAddressTable(value: unknown): SeasonAddresses {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("madara address table is not an object");
  }
  const addresses = value as Record<string, unknown>;
  for (const key of REQUIRED_ADDRESS_KEYS) {
    if (typeof addresses[key] !== "string" || addresses[key] === "") {
      throw new Error(`madara address table is missing ${key}`);
    }
  }
  return new Proxy(addresses, {
    get(target, key) {
      if (typeof key === "string" && KNOWN_ADDRESS_KEYS.has(key) && !(key in target)) {
        throw new Error(`madara address table does not define ${key}`);
      }
      return Reflect.get(target, key);
    },
  }) as unknown as SeasonAddresses;
}
