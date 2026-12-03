import { expect, it } from "vitest";

import { serverNameOf, siteOf } from "./link-relay.mjs";

const u16 = (value) => [value >> 8, value & 0xff];

const clientHello = (extensions) => {
  const body = [
    ...u16(0x0303),
    ...new Array(32).fill(7),
    0,
    ...u16(2),
    0x13,
    0x01,
    1,
    0,
    ...u16(extensions.length),
    ...extensions,
  ];
  const handshake = [1, 0, ...u16(body.length), ...body];
  return Buffer.from([22, 3, 1, ...u16(handshake.length), ...handshake]);
};

const extension = (type, data) => [...u16(type), ...u16(data.length), ...data];

const serverName = (host) => {
  const name = [...Buffer.from(host)];
  const entry = [0, ...u16(name.length), ...name];
  return extension(0, [...u16(entry.length), ...entry]);
};

it("reads the host a TLS client asks for, past the extensions before it", () => {
  const hello = clientHello([...extension(0x000a, [0, 2, 0, 0x1d]), ...serverName("herald.dev-realms.party")]);

  expect(serverNameOf(hello)).toBe("herald.dev-realms.party");
});

it("names no host for a hello without one or for bytes that are not a hello", () => {
  expect(serverNameOf(clientHello(extension(0x000a, [0, 2, 0, 0x1d])))).toBeNull();
  expect(serverNameOf(Buffer.from([22, 3, 1, 0, 2, 1, 0]))).toBeNull();
});

it("relays the domain the played origin belongs to", () => {
  expect(siteOf("https://play.dev-realms.party")).toBe("dev-realms.party");
});
