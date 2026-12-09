import { AppButton, AppDialog, AppTabs } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";
import type { ShopConfirmSurface } from "@/ui/features/frontier/shop/shop-confirm";

export const APP_CONFIRM_SURFACE: ShopConfirmSurface = {
  Frame: ({ question, pay, onPay, onCancel, children }) => (
    <AppDialog
      title={question}
      onClose={onCancel}
      actions={
        <>
          <AppButton kind="quiet" onClick={onCancel}>
            {words.cancel}
          </AppButton>
          <AppButton kind="primary" data-shop-pay={pay.kind} disabled={pay.disabled} busy={pay.busy} onClick={onPay}>
            {pay.verb}
          </AppButton>
        </>
      }
    >
      <div data-shop-confirm="" className="shop-confirm__body">
        {children}
      </div>
    </AppDialog>
  ),
  SealChoice: ({ label, tabs, value, onChange }) => (
    <AppTabs label={label} tabs={tabs} value={value} onChange={onChange} />
  ),
  Line: ({ line }) => <span className="text-app-label text-app-muted">{line}</span>,
  OtherPay: ({ pay }) => (
    <AppButton kind="secondary" data-shop-pay={pay.kind} disabled={pay.disabled} busy={pay.busy} onClick={pay.onPay}>
      {pay.verb}
    </AppButton>
  ),
};
