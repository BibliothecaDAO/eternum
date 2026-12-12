import type { ShopPaymentMethods } from "@realms-world/identity";

import { AppButton, AppPanel } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { cancelCheckoutLabel, otherWalletChainsOf, type ShopGameRef } from "./fragment-payment";
import type { ShopOrder } from "./fragments-route";
import { useCheckoutStage, type PaymentInFlight } from "./payment-in-flight";
import { PaymentMethodMarks } from "./payment-method-marks";
import { PrivyWallets, useOtherWallet, type OtherWalletChains } from "./privy-wallet";
import { useWalletSources, WalletPayCheckout } from "./wallet-pay-checkout";

interface OtherWalletCheckoutProps {
  readonly game: ShopGameRef;
  readonly methods: ShopPaymentMethods;
  readonly order: ShopOrder;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

const OtherWalletCheckout = (props: OtherWalletCheckoutProps) => {
  if (!props.methods.layerswap) return null;
  const chains = otherWalletChainsOf(props.methods);
  return (
    <PrivyWallets appId={props.methods.layerswap.privyAppId} chains={chains}>
      <OtherWalletPayment {...props} chains={chains} />
    </PrivyWallets>
  );
};

const OtherWalletPayment = ({
  chains,
  methods,
  ...purchase
}: OtherWalletCheckoutProps & { readonly chains: OtherWalletChains }) => {
  const { wallet, connected, connect } = useOtherWallet(chains);
  useWalletSources(purchase.game, purchase.order, connected);
  const checkout = useCheckoutStage();
  if (!wallet) return <ConnectOtherWallet order={purchase.order} onConnect={connect} onCancel={purchase.onCancel} />;
  return (
    <WalletPayCheckout
      {...purchase}
      key={wallet.address}
      wallet={wallet}
      onChangeWallet={connect}
      checkout={checkout}
      directEvm={methods.evm ?? undefined}
    />
  );
};

const ConnectOtherWallet = ({
  order,
  onConnect,
  onCancel,
}: {
  order: ShopOrder;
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
        {cancelCheckoutLabel(order)}
      </AppButton>
    </div>
  </AppPanel>
);

export default OtherWalletCheckout;
