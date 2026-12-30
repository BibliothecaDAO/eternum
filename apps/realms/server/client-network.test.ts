import { expect, it } from "vitest";
import { clientNetworkOf } from "./client-network";

const networkOf = (address: string) =>
  clientNetworkOf(new Request("https://play.realms.test", { headers: { "cf-connecting-ip": address } }));

it.each([
  ["192.0.2.7", "192.0.2.7"],
  ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
  ["2001:0DB8:0001:0002::ffff", "2001:db8:1:2::/64"],
  ["2001:db8::1", "2001:db8:0:0::/64"],
  ["2001:db8:1:3::1", "2001:db8:1:3::/64"],
])("counts %s as %s", (address, network) => expect(networkOf(address)).toBe(network));
