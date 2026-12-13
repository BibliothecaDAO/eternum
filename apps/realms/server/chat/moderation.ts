import { WorkerEntrypoint } from "cloudflare:workers";
import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";

import type { IdentityEnv } from "../env";
import type { ChatModerationApi, ChatTimeoutHours, RemovedMessages } from "./moderation-api";
import { chosenNames } from "../profiles";
import { openRooms, parseChatRoom } from "./rooms";

export class ChatModeration extends WorkerEntrypoint<IdentityEnv> implements ChatModerationApi {
  override fetch() {
    return new Response(null, { status: 404 });
  }

  rooms() {
    return openRooms(this.env);
  }

  async room(id: string | null) {
    const room = id ?? GLOBAL_CHAT_CHANNEL_ID;
    return { id: room, messages: await this.roomOf(room).messages() };
  }

  async remove(room: string, which: RemovedMessages) {
    return this.roomOf(room).removeMessages(which);
  }

  async timedOut() {
    const standing = await this.roomOf(GLOBAL_CHAT_CHANNEL_ID).timedOut();
    const names = await chosenNames(
      this.env.DB,
      standing.map(({ realmsId }) => realmsId),
    );
    return standing.map((player) => ({ ...player, name: names.get(player.realmsId) ?? null }));
  }

  async timeOut(realmsId: string, hours: ChatTimeoutHours) {
    return this.roomOf(GLOBAL_CHAT_CHANNEL_ID).timeOut(realmsId, hours);
  }

  async liftTimeout(realmsId: string) {
    await this.roomOf(GLOBAL_CHAT_CHANNEL_ID).liftTimeout(realmsId);
  }

  private roomOf(id: string) {
    const room = parseChatRoom(id);
    if (!room) throw new Error("No such chat room");
    return this.env.CHAT_ROOM.get(this.env.CHAT_ROOM.idFromName(room));
  }
}
