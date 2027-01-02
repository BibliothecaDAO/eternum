import { IdentityRequestError } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";

type IdentityClient = typeof identityClient;

const unauthorized = async (): Promise<never> => {
  throw new IdentityRequestError(401, "unauthorized");
};

const SIGNED_OUT = {
  getSession: async () => null,
  signIn: unauthorized,
  linkWallet: unauthorized,
  unlinkWallet: unauthorized,
  deleteAccount: unauthorized,
  listSignInProviders: unauthorized,
  availableSignInProviders: unauthorized,
  sendSignInCode: unauthorized,
  signInWithCode: unauthorized,
  claimSocialHandoff: unauthorized,
  socialSignInUrl: unauthorized,
  approveDeviceChange: unauthorized,
  readDefaultWallet: unauthorized,
  readWalletStanding: unauthorized,
  gameRegistrationOptions: unauthorized,
  finishGameRegistration: unauthorized,
  gameAccess: unauthorized,
  createDefaultWallet: unauthorized,
  buildDefaultWalletCall: unauthorized,
  executeDefaultWalletCall: unauthorized,
  startWalletRecovery: unauthorized,
  signOut: unauthorized,
  updateUser: unauthorized,
  getNotificationPreferences: unauthorized,
  saveNotificationPreferences: unauthorized,
  addOpeningProgress: unauthorized,
  getOrderIntent: async () => ({ order: null, members: {} }),
  chooseOrder: unauthorized,
  getSealCode: unauthorized,
  giftedSealCodes: unauthorized,
  accountHistory: unauthorized,
  accountPartners: unauthorized,
  checkPartnerWallet: unauthorized,
  redeemSealCode: unauthorized,
  createShare: unauthorized,
  sharePosted: unauthorized,
  uploadShareCard: unauthorized,
  openShare: unauthorized,
  joinedShare: unauthorized,
  inviteClaimOpen: unauthorized,
  shareTally: unauthorized,
  createInvite: unauthorized,
  invitedFriends: unauthorized,
  priceFragments: unauthorized,
  payFragments: unauthorized,
  fragmentQuoteStatus: unauthorized,
  shopPaymentMethods: unauthorized,
  quoteExternalPayment: unauthorized,
  quoteLayerswapPayment: unauthorized,
  walletSources: unauthorized,
  authorizeLayerswapDeposit: unauthorized,
  payExternalPayment: unauthorized,
  externalQuoteStatus: unauthorized,
  createStripeIntent: unauthorized,
  stripePayment: unauthorized,
  getPushConfiguration: unauthorized,
  registerPushSubscription: unauthorized,
  getPushSubscriptionStatus: unauthorized,
  setPushGameForeground: unauthorized,
  sendAlertsOn: unauthorized,
  revokePushSubscription: unauthorized,
} satisfies IdentityClient;

export const answerIdentityInTab = (answers: Partial<IdentityClient>): (() => void) => {
  const previous = { ...identityClient };
  Object.assign(identityClient, SIGNED_OUT, answers);
  return () => {
    Object.assign(identityClient, previous);
  };
};
