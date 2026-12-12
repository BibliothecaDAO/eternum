import { startFakeMadara, type RecordedBlock } from "./fake-madara";
import { homeRingAnswer } from "./streams";

type Rules = Map<string, Record<string, Record<string, unknown>>>;
type Command =
  | { type: "start"; blocks: Map<number, RecordedBlock>; chainId: string; head: number; rules: Rules }
  | { type: "head"; block: number }
  | { type: "stop" };

const port = self as unknown as {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<Command>) => void) | null;
};
let node: ReturnType<typeof startFakeMadara> | undefined;

port.onmessage = (event) => {
  const command = event.data;
  if (command.type === "start") {
    const { blocks, chainId, head, rules } = command;
    node = startFakeMadara({ blocks, chainId, head, call: (calldata) => homeRingAnswer(rules, calldata) });
    port.postMessage({ url: node.url });
  } else if (command.type === "head") {
    node!.setHead(command.block);
  } else {
    node?.stop();
    port.postMessage({ stopped: true });
  }
};

export {};
