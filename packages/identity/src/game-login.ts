export const gameRpId = (origin: string) => {
  if (origin === "https://play.dev-realms.party") return "dev-realms.party";
  if (origin === "https://play.realms.party") return "realms.party";
  return null;
};

export interface GameChallengeRequest {
  gameSlug: string;
  deviceKey: string;
  registryAddress: string;
}

export interface GameChallenge {
  id: string;
  challenge: string;
  rpId: string;
}

export interface GameRegistrationOptions extends GameChallenge {
  userHandle: string;
}

export interface GameRegistration {
  id: string;
  credentialId: string;
  clientDataJSON: string;
  attestationObject: string;
  resident: boolean;
}

export interface GameDeviceRequest extends GameChallengeRequest {
  id: string;
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  userHandle: string;
}

export interface GameLogin {
  realmsId: string;
  account: string;
  target: string;
  chainId: string;
}

export interface GameAccess {
  enabled: boolean;
  devices: readonly string[];
}
