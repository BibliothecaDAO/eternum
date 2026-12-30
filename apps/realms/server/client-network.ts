export const clientNetworkOf = (request: Request): string => {
  const address = request.headers.get("cf-connecting-ip") ?? "unknown";
  return address.includes(":") ? ipv6NetworkOf(address) : address;
};

const ipv6NetworkOf = (address: string): string => {
  const [head = "", tail] = new URL(`http://[${address}]/`).hostname.slice(1, -1).split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  return `${[...left, ...Array<string>(zeros).fill("0"), ...right].slice(0, 4).join(":")}::/64`;
};
