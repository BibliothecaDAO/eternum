import type { ShopPaymentMethods } from "@realms-world/identity";

import { AppButton, AppPanel } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { EvmPayment } from "./evm-checkout";
import { cancelCheckoutLabel, otherWalletChainsOf, type ShopGameRef } from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";
import { useCheckoutStage, type PaymentInFlight } from "./payment-in-flight";
import { PaymentMethodMarks } from "./payment-method-marks";
import { PrivyWallets, useOtherWallet, type OtherWalletChains } from "./privy-wallet";
import { SolanaPayment } from "./solana-checkout";
import { WalletPayCheckout, walletFamilyOf } from "./wallet-pay-checkout";

interface OtherWalletCheckoutProps {
  readonly game: ShopGameRef;
  readonly methods: ShopPaymentMethods;
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

const OtherWalletCheckout = (props: OtherWalletCheckoutProps) => {
  const appId =
    props.methods.layerswap?.privyAppId ?? props.methods.evm?.privyAppId ?? props.methods.solana?.privyAppId;
  if (!appId) return null;
  const chains = otherWalletChainsOf(props.methods);
  return (
    <PrivyWallets appId={appId} chains={chains}>
      <OtherWalletPayment {...props} chains={chains} />
    </PrivyWallets>
  );
};

const OtherWalletPayment = ({
  chains,
  methods,
  ...order
}: OtherWalletCheckoutProps & { readonly chains: OtherWalletChains }) => {
  const { wallet, connect } = useOtherWallet(chains);
  const checkout = useCheckoutStage();
  if (wallet && methods.layerswap?.families.includes(walletFamilyOf(wallet))) {
    return (
      <WalletPayCheckout
        {...order}
        key={wallet.address}
        wallet={wallet}
        onChangeWallet={connect}
        checkout={checkout}
        directEvm={methods.evm ?? undefined}
      />
    );
  }
  if (wallet?.type === "ethereum" && methods.evm && chains.ethereum) {
    return (
      <EvmPayment
        {...order}
        wallet={wallet}
        onChangeWallet={connect}
        checkout={checkout}
        chainId={methods.evm.chainId}
        tokens={methods.evm.tokens}
      />
    );
  }
  if (wallet?.type === "solana" && methods.solana && chains.solana) {
    return (
      <SolanaPayment
        {...order}
        wallet={wallet}
        onChangeWallet={connect}
        cluster={methods.solana.cluster}
        tokens={methods.solana.tokens}
      />
    );
  }
  return <ConnectOtherWallet target={order.target} onConnect={connect} onCancel={order.onCancel} />;
};

const ConnectOtherWallet = ({
  target,
  onConnect,
  onCancel,
}: {
  target?: DirectPurchaseTarget;
  onConnect: () => void;
  onCancel: () => void;
}) => (
  <AppPanel
    title={
      <span className="flex items-center gap-3">
        <PaymentMethodMarks method="wallet" size={28} />
        {words.fragmentsPage.connectWalletHeading}
      </span>
    }
  >
    <div className="flex flex-wrap gap-2" data-other-wallet-connect>
      <AppButton kind="primary" size="lg" onClick={onConnect}>
        {words.fragmentsPage.chooseWallet}
      </AppButton>
      <AppButton kind="quiet" onClick={onCancel}>
        {cancelCheckoutLabel(target)}
      </AppButton>
    </div>
  </AppPanel>
);

export default OtherWalletCheckout;
