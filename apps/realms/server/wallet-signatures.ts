import {
  BaseError,
  createPublicClient,
  encodeDeployData,
  erc6492SignatureValidatorAbi,
  erc6492SignatureValidatorByteCode,
  hashMessage,
  hexToBool,
  http,
  HttpRequestError,
  TimeoutError,
  verifyMessage,
  type Hex,
  type PublicClient,
} from "viem";

type WalletProof = { wallet: Hex; message: string; signature: Hex };

export type WalletSignatures = (proof: WalletProof) => Promise<boolean>;

export const walletSignaturesOnBase = (rpcUrl: string | null, fetchFn?: typeof fetch): WalletSignatures => {
  if (rpcUrl === null) return keySigned;
  const client = createPublicClient({ transport: http(rpcUrl, { fetchFn, retryCount: 0 }) });
  return async (proof) => (await keySigned(proof)) || (await smartWalletSigned(client, proof));
};

const keySigned = ({ wallet, message, signature }: WalletProof) =>
  verifyMessage({ address: wallet, message, signature }).catch(() => false);

const smartWalletSigned = async (client: PublicClient, { wallet, message, signature }: WalletProof) => {
  const data = encodeDeployData({
    abi: erc6492SignatureValidatorAbi,
    bytecode: erc6492SignatureValidatorByteCode,
    args: [wallet, hashMessage(message), signature],
  });
  const answer = await client.call({ data }).catch((error: unknown) => {
    if (isUnreachable(error)) throw error;
    return { data: undefined };
  });
  return answer.data !== undefined && hexToBool(answer.data);
};

const isUnreachable = (error: unknown) =>
  error instanceof BaseError &&
  error.walk((cause) => cause instanceof HttpRequestError || cause instanceof TimeoutError) !== null;
