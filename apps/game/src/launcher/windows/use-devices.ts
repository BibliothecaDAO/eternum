import {
  type DeviceShard,
  getOrCreateDeviceKey,
  readAccountDevices,
  revokeAccountDevice,
} from "@bibliothecadao/eternum";
import { useCallback, useEffect, useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import { openDirectoryShard } from "@/runtime/world/shards";
import { words } from "@/ui/design-system/kit/words";
import { getShardRpcProvider } from "@/utils/shard-rpc-provider";

import { useRealmsPlayer } from "@/shell/herald";
import { useReportedFailure } from "./service-failure";

const deviceShard = async (): Promise<DeviceShard> => {
  const shard = await openDirectoryShard();
  if (!shard) throw new Error("no_official_chain");
  return { ...shard, provider: getShardRpcProvider(shard.rpcUrl) };
};

const deviceName = (key: string) => words.profile.device(BigInt(key).toString(16).slice(-4));

export interface DeviceView {
  key: string;
  name: string;
  isThis: boolean;
}

export interface DevicesView {
  devices: readonly DeviceView[] | null;
  removing: string | null;
  retry: (() => void) | null;
  remove: (key: string) => void;
}

export const useDevices = (onRemoved?: () => void): DevicesView => {
  const [thisDevice] = useState(() => getOrCreateDeviceKey(localStorage).publicKey);
  const { data: address, error: playerError } = useRealmsPlayer();
  const [keys, setKeys] = useState<string[] | null>(null);
  const [failed, setFailed] = useState<{ error: unknown; retry: () => void } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!address) return;
    try {
      setKeys(await readAccountDevices(address, await deviceShard()));
      setFailed(null);
    } catch (error) {
      setFailed({ error, retry: () => void load() });
    }
  }, [address]);
  useEffect(() => {
    void load();
  }, [load]);

  const remove = useCallback(
    async (deviceKey: string) => {
      if (!address) return;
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
        onRemoved?.();
      } catch (error) {
        setFailed({ error, retry: () => void remove(deviceKey) });
      }
      setRemoving(null);
    },
    [address, load, onRemoved],
  );

  const failure = playerError ? { error: playerError, retry: () => void load() } : failed;
  useReportedFailure("devices", failure?.error);
  return {
    devices:
      keys?.map((key) => {
        const isThis = BigInt(key) === BigInt(thisDevice);
        return { key, isThis, name: isThis ? words.profile.thisDevice : deviceName(key) };
      }) ?? null,
    removing,
    retry: failure?.retry ?? null,
    remove: (key) => void remove(key),
  };
};
