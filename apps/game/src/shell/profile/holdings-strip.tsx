import { canonicalRealm } from "@bibliothecadao/eternum";

import { useHeldRealms } from "@/hooks/use-holdings";
import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppEmpty } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { MARKET } from "../community";
import { ShellWindow } from "../frame/shell-window";

export const RealmsStatus = ({ held }: { held: ReturnType<typeof useHeldRealms>["held"] }) => {
  if (held.isError)
    return (
      <AppEmpty
        icon="realm"
        line={words.heldRealmsUnreadable}
        action={
          <AppButton kind="secondary" onClick={() => void held.refetch()}>
            {words.tryAgain}
          </AppButton>
        }
      />
    );
  if (held.data?.length === 0) return <AppEmpty icon="realm" line={words.noHeldRealms} />;
  return null;
};

export const RealmsSheet = ({
  held,
  onClose,
}: {
  held: ReturnType<typeof useHeldRealms>["held"];
  onClose: () => void;
}) => (
  <ShellWindow title={words.yourRealms} onClose={onClose}>
    <div className="flex flex-col gap-4">
      {held.isError || held.data?.length === 0 ? (
        <RealmsStatus held={held} />
      ) : (
        <ul className="flex flex-col gap-2" aria-label={words.yourRealms}>
          {held.data?.map(({ realmId }) => (
            <li key={realmId} className="flex items-center gap-3 text-app-strong text-app-ink">
              <Icon name="realm" size={36} />
              {words.numberedRealm(realmId, canonicalRealm(realmId)?.name)}
            </li>
          ))}
        </ul>
      )}
      <AppButton kind="secondary" icon="trade" onClick={() => window.open(MARKET, "_blank", "noopener")}>
        {words.app.market}
      </AppButton>
    </div>
  </ShellWindow>
);
