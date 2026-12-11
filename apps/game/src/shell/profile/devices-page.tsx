import { words } from "@/ui/design-system/kit/words";
import { useCallback, useEffect, useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import { openDirectoryShard } from "@/runtime/world/shards";
import { getShardRpcProvider } from "@/utils/shard-rpc-provider";
import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppDialog, AppSetting } from "@/ui/design-system/kit/app-elements";
import {
  getOrCreateDeviceKey,
  readAccountDevices,
  revokeAccountDevice,
  type DeviceShard,
} from "@bibliothecadao/eternum";

import { useRealmsPlayer } from "../herald";
import { Loading } from "../loading";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";

const deviceShard = async (): Promise<DeviceShard> => {
  const shard = await openDirectoryShard();
  if (!shard) throw new Error("no_official_chain");
  return { ...shard, provider: getShardRpcProvider(shard.rpcUrl) };
};

/** A device's name until the identity Worker stores names at registration: "Device" and its key's last four. */
const deviceName = (key: string) => words.profile.device(BigInt(key).toString(16).slice(-4));

/**
 * Devices (spec 11): each device with its name, This device ticked, Remove on the others; Remove asks first and
 * shows Removing… on its row while the page can be left.
 */
export const DevicesCard = () => {
  const thisDevice = getOrCreateDeviceKey(localStorage).publicKey;
  const player = useRealmsPlayer();
  const address = player.data;
  const [devices, setDevices] = useState<string[] | null>(null);
  const [failed, setFailed] = useState<{ error: unknown; retry: () => void } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!address) return;
    try {
      setDevices(await readAccountDevices(address, await deviceShard()));
      setFailed(null);
    } catch (error) {
      setFailed({ error, retry: () => void load() });
    }
  }, [address]);
  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (deviceKey: string) => {
    if (!address) return;
    setAsking(null);
    setFailed(null);
    setRemoving(deviceKey);
    try {
      await revokeAccountDevice({
        shard: await deviceShard(),
        account: address,
        deviceKey,
        revoke: identityClient.approveDeviceChange,
      });
      await load();
    } catch (error) {
      setFailed({ error, retry: () => void remove(deviceKey) });
    }
    setRemoving(null);
  };

  const failure = player.error ? { error: player.error, retry: () => void load() } : failed;
  if (!devices && !failure) return <Loading />;
  return (
    <>
      {devices && <DeviceRows devices={devices} thisDevice={thisDevice} removing={removing} onRemove={setAsking} />}
      {failure && (
        <div className="p-3">
          <ServiceFailure service="devices" error={failure.error} retry={failure.retry} />
        </div>
      )}
      {asking && (
        <AppDialog
          title={words.profile.removeAsk(deviceName(asking))}
          onClose={() => setAsking(null)}
          actions={
            <>
              <AppButton kind="quiet" onClick={() => setAsking(null)}>
                {words.keep}
              </AppButton>
              <AppButton kind="danger" onClick={() => void remove(asking)}>
                {words.profile.remove}
              </AppButton>
            </>
          }
        >
          {words.profile.removeCost}
        </AppDialog>
      )}
    </>
  );
};

/** A device's row: its name, then This device ticked, or Remove (Removing… while it runs). */
const DeviceRows = ({
  devices,
  thisDevice,
  removing,
  onRemove,
}: {
  devices: string[];
  thisDevice: string;
  removing: string | null;
  onRemove: (device: string) => void;
}) => {
  const isThisDevice = (device: string) => BigInt(device) === BigInt(thisDevice);
  return (
    <>
      {!devices.some(isThisDevice) && (
        <AppSetting icon="monitor" name={words.profile.thisDevice} value={words.profile.notAdded} />
      )}
      {devices.map((device) => (
        <AppSetting
          key={device}
          icon="monitor"
          name={isThisDevice(device) ? words.profile.thisDevice : deviceName(device)}
          control={
            isThisDevice(device) ? (
              <Icon name="check" size={22} />
            ) : (
              <AppButton
                kind="secondary"
                tone="bad"
                busy={removing === device ? words.profile.removing : undefined}
                disabled={removing !== null}
                onClick={() => onRemove(device)}
              >
                {words.profile.remove}
              </AppButton>
            )
          }
        />
      ))}
    </>
  );
};
