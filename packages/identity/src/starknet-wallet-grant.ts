export const STARKNET_WALLET_GRANT = { label: "Starknet wallet" } as const;

export const starknetWalletGrantId = (realmsId: string): string => `starknet-wallet:${realmsId.toLowerCase()}`;
