export const PARTNERS = ["clash-of-coins"] as const;
export type Partner = (typeof PARTNERS)[number];

export const PARTNER_NAMES = { "clash-of-coins": "Clash of Coins" } as const satisfies Record<Partner, string>;

export const PARTNER_CHAIN_IDS = { "clash-of-coins": 8453 } as const satisfies Record<Partner, number>;

export const isPartner = (value: string): value is Partner => (PARTNERS as readonly string[]).includes(value);

export const EVM_WALLET_PATTERN = /^0x[0-9a-fA-F]{40}$/;

export const partnerCheckMessage = ({ partner, name, wallet }: { partner: Partner; name: string; wallet: string }) =>
  [
    `Confirm that you play ${PARTNER_NAMES[partner]} on Realms.`,
    `Account: ${name}`,
    `Wallet: ${wallet}`,
    "This only confirms you own this wallet. It costs nothing and moves no funds.",
  ].join("\n");

export const backupProofMessage = (wallet: string) =>
  `Make this wallet the backup of my Realms wallet ${wallet}. This moves no money.`;
