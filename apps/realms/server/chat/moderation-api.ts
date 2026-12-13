export const CHAT_TIMEOUT_HOURS = [1, 24, 168, 720] as const;
export type ChatTimeoutHours = (typeof CHAT_TIMEOUT_HOURS)[number];

export const SLUR_TIMEOUT_HOURS = 24 satisfies ChatTimeoutHours;

export const CHAT_REMOVAL_LIMIT = 100;

export interface RoomMessage {
  id: string;
  realmsId: string;
  name: string | null;
  text: string;
  at: number;
}

export interface TimedOutPlayer {
  realmsId: string;
  name: string | null;
  until: number;
}

export interface ModeratedRoom {
  id: string;
  messages: RoomMessage[];
}

export type RemovedMessages = { id: string } | { realmsId: string };

export interface ChatModerationApi {
  rooms(): Promise<{ id: string; name: string }[]>;
  room(id: string | null): Promise<ModeratedRoom>;
  remove(room: string, which: RemovedMessages): Promise<RoomMessage[]>;
  timedOut(): Promise<TimedOutPlayer[]>;
  timeOut(realmsId: string, hours: ChatTimeoutHours): Promise<{ until: number } | null>;
  liftTimeout(realmsId: string): Promise<void>;
}
