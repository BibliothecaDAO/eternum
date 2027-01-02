let strangers = 0;

export function stranger(): string {
  const index = strangers++;
  return `10.${1 + (index >> 16)}.${(index >> 8) & 255}.${index & 255}`;
}

export const openedFrom = (url: string, caller: string) =>
  new WebSocket(url, { headers: { "x-forwarded-for": caller } } as unknown as string[]);
