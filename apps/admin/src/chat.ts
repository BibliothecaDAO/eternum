import {
  CHAT_REMOVAL_LIMIT,
  CHAT_TIMEOUT_HOURS,
  type ChatModerationApi,
  type ChatTimeoutHours,
  type ModeratedRoom,
  type RemovedMessages,
  type RoomMessage,
  type TimedOutPlayer,
} from "../../realms/server/chat/moderation-api";
import type { AuditRow } from "./audit";
import type { Act, Answer } from "./launch";
import { part, type Part } from "./views";

const REALMS_ID = /^0x[0-9a-f]{1,64}$/;
const ROOM = /^[a-z0-9:-]{1,128}$/;
const MESSAGE_ID = /^[0-9a-f-]{36}$/;

interface ChatView {
  rooms: Part<{ id: string; name: string }[]>;
  room: Part<ModeratedRoom>;
  timedOut: Part<TimedOutPlayer[]>;
  timeoutHours: typeof CHAT_TIMEOUT_HOURS;
  removalLimit: number;
}

export const chatView = async (chat: ChatModerationApi, room: string | null): Promise<ChatView> => {
  const [rooms, opened, timedOut] = await Promise.all([
    part(() => chat.rooms()),
    part(() => chat.room(room)),
    part(() => chat.timedOut()),
  ]);
  return { rooms, room: opened, timedOut, timeoutHours: CHAT_TIMEOUT_HOURS, removalLimit: CHAT_REMOVAL_LIMIT };
};

export const removedIn = ({ state, request, response }: AuditRow): RoomMessage[] => {
  if (state !== "done" || !response || !JSON.parse(request).room) return [];
  return (JSON.parse(response) as { removed?: RoomMessage[] }).removed ?? [];
};

const answer = (value: object, status = 200): Answer => ({ status, body: JSON.stringify(value) });

const field = (body: Record<string, unknown>, name: string, pattern: RegExp): string => {
  const value = body[name];
  if (typeof value !== "string" || !pattern.test(value)) throw new Error(`Chat action needs its ${name}`);
  return value;
};

const isTimeoutHours = (value: unknown): value is ChatTimeoutHours =>
  CHAT_TIMEOUT_HOURS.some((hours) => hours === value);

const removal = (chat: ChatModerationApi, action: string, room: string, which: RemovedMessages): Act => ({
  action,
  request: { room, ...which },
  send: async () => answer({ removed: await chat.remove(room, which) }),
});

export const CHAT_ACTS: Record<string, (chat: ChatModerationApi, body: Record<string, unknown>) => Act> = {
  "remove-message": (chat, body) =>
    removal(chat, "Delete a chat message", field(body, "room", ROOM), { id: field(body, "id", MESSAGE_ID) }),
  "remove-player-messages": (chat, body) =>
    removal(chat, "Delete a player's chat messages", field(body, "room", ROOM), {
      realmsId: field(body, "realmsId", REALMS_ID),
    }),
  "time-out": (chat, body) => {
    const realmsId = field(body, "realmsId", REALMS_ID);
    const { hours } = body;
    if (!isTimeoutHours(hours)) throw new Error(`A chat timeout lasts ${CHAT_TIMEOUT_HOURS.join(", ")} hours`);
    return {
      action: `Time out a player in chat, ${hours} h`,
      request: { realmsId, hours },
      send: async () => {
        const timedOut = await chat.timeOut(realmsId, hours);
        return timedOut ? answer(timedOut) : answer({ error: "This account was deleted" }, 410);
      },
    };
  },
  "lift-timeout": (chat, body) => {
    const realmsId = field(body, "realmsId", REALMS_ID);
    return {
      action: "Lift a player's chat timeout",
      request: { realmsId },
      send: async () => {
        await chat.liftTimeout(realmsId);
        return answer({ lifted: realmsId });
      },
    };
  },
};
