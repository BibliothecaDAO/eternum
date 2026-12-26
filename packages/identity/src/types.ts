export interface IdentityUser {
  id: string;
  /** The Realms account's on-chain id; notifications, profiles and gameplay accounts are keyed by it. */
  realmsId: string;
  createdAt?: string | null;
  walletLinkedAt?: number | null;
  address?: string | null;
  name: string;
  email: string;
  /** Whether the player signed in with a code sent to `email`, so the address is theirs. */
  emailVerified?: boolean;
  /** The display name offered before the player chooses one, from the name their sign-in provider knows. */
  suggestedName?: string | null;
  /** The chosen portrait id ("01".."12"), or null before the user picks one. */
  image?: string | null;
}

/** What identity knows about a player in public: the chosen name and portrait, or nulls before they chose. */
export interface IdentityProfile {
  name: string | null;
  portrait: string | null;
  realmsId?: string;
}

export interface SeasonOnePlayers {
  profiles: Record<number, IdentityProfile>;
  own: number | null;
}

export interface SeasonZeroPlayer {
  own: number | null;
}

export interface IdentitySessionRecord {
  id: string;
  expiresAt: string | Date;
  userId: string;
}

export interface Session {
  session: IdentitySessionRecord;
  user: IdentityUser;
}

export type IdentityChainId = "SN_MAIN" | "SN_SEPOLIA";

export interface LedgerPayDecision {
  chainId: string;
  claimId: string;
  transactionHash: string;
  realmsId: string;
  wallet: string;
  seasonId: number;
  amount: string;
}
