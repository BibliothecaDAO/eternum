import { GLOBAL_CHAT_CHANNEL_ID, type WorldChatMessage } from "@bibliothecadao/types";

import { LAB_GAME, wire, type LabScenario } from "@/testing/frontier/facts";
import { farPlaceScenario, NEIGHBOUR_ARMY } from "./far-place-scenario";

const SPEAKERS = ["Isolde", "Bran", "Corwin", "Dagny", "Elric", "Fenna", "Garth", "Hild"];
const ROOM_MESSAGES = 50;
const ARMY_CHANGE_MS = 200;

const speakerMessage = (index: number): WorldChatMessage => {
  const name = SPEAKERS[index % SPEAKERS.length]!;
  const other = SPEAKERS[(index + 3) % SPEAKERS.length]!;
  return {
    id: `busy-chat-${index}`,
    zoneId: GLOBAL_CHAT_CHANNEL_ID,
    sender: { playerId: `0x${(0x300 + (index % SPEAKERS.length)).toString(16)}`, displayName: name },
    content: index % 3 === 0 ? `@${other} the camp east of the river is open` : `holding the line at day ${index}`,
    createdAt: new Date(Date.now() - (ROOM_MESSAGES - index) * 60_000).toISOString(),
  };
};

export const busyChatScenario = (): LabScenario => {
  const game = farPlaceScenario();
  const key = { game_id: LAB_GAME.gameId, explorer_id: BigInt(NEIGHBOUR_ARMY) };
  const army = game.store.require("ExplorerTroops", key);
  const armyKey = game.store.wireKeyOf("ExplorerTroops", key)!;
  const shared = game.chat?.(GLOBAL_CHAT_CHANNEL_ID) ?? [];
  const messages = [
    ...Array.from({ length: ROOM_MESSAGES - shared.length }, (_, index) => speakerMessage(index)),
    ...shared,
  ];
  let changes = 0;
  const changeTheArmy = () => {
    changes += 1;
    const troops = { ...army.troops, count: army.troops.count + BigInt(changes % 2) };
    window.__labChain?.writeBlock([{ model: "ExplorerTroops", key: armyKey, value: wire({ ...army, troops }) }]);
  };
  return {
    ...game,
    scoped: false,
    chat: (zoneId) => (zoneId === GLOBAL_CHAT_CHANNEL_ID ? messages : []),
    startDevice: () => void window.setInterval(changeTheArmy, ARMY_CHANGE_MS),
  };
};
