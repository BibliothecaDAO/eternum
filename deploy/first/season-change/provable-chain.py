"""Whether a running chain can take proofs later: its settings are the proven ones, and no transaction signs a price.

    python3 - RUN_DIRECTORY CHAIN_ID SETTINGS < provable-chain.py
"""
import json
from pathlib import Path
import re
import subprocess
import sys

NODE = "http://127.0.0.1:9944/rpc/v0_10_2"
BLOCKS_AT_ONCE = 50


def faults(directory, chain, settings):
    values = dict(line.split("=", 1) for line in (directory / ".env").read_text().splitlines() if "=" in line)
    container = f"{values['SHARD_NAME']}-madara-1"
    served = ask(container, [("starknet_chainId", []), ("starknet_blockNumber", [])])
    return [
        *([] if served[0] == chain else [f"the node serves chain {served[0]}, not {chain}"]),
        *flag_faults(json.loads(docker("inspect", "--format", "{{json .Args}}", container)), settings["flags"]),
        *config_faults((directory / "data/chain-config.yaml").read_text(), settings["config"]),
        *block_faults(container, served[1], settings["config"]["latest_protocol_version"]),
    ], served[1]


def flag_faults(running, flags):
    return [f"the node runs without {flag}" for flag in flags if flag not in running]


def config_faults(text, expected):
    found = dict(re.findall(r'^(\w+): "(.*)"$', text, re.MULTILINE))
    return [f"{key} is {found.get(key)}, not {value}" for key, value in expected.items() if found.get(key) != value]


def block_faults(container, head, version):
    found = []
    for first in range(0, head + 1, BLOCKS_AT_ONCE):
        numbers = range(first, min(first + BLOCKS_AT_ONCE, head + 1))
        blocks = ask(container, [("starknet_getBlockWithTxs", [{"block_number": number}]) for number in numbers])
        for number, block in zip(numbers, blocks):
            if number == 0 and block["transactions"]:
                found.append("block 0 holds transactions")
            if number > 0 and block["starknet_version"] != version:
                found.append(f"block {number} is of protocol {block['starknet_version']}")
            found += [f"block {number}: {transaction['transaction_hash']} {fault}"
                      for transaction in block["transactions"] if (fault := transaction_fault(transaction))]
    return found


def transaction_fault(transaction):
    bounds = transaction.get("resource_bounds")
    if not bounds:
        return "signs no resource bounds"
    if any(int(bound["max_price_per_unit"], 16) for bound in bounds.values()):
        return "signs a gas price"
    if int(transaction["tip"], 16):
        return "signs a tip"
    carried = [name for name in ("paymaster_data", "account_deployment_data", "proof_facts") if transaction.get(name)]
    return f"carries {', '.join(carried)}" if carried else None


def ask(container, calls):
    requests = [{"jsonrpc": "2.0", "id": index, "method": method, "params": params} for index, (method, params) in enumerate(calls)]
    answers = json.loads(docker("exec", "-i", container, "curl", "-s", "-m", "30", "-H", "content-type: application/json",
                                "-d", "@-", NODE, asked=json.dumps(requests)))
    results = {answer["id"]: answer["result"] for answer in answers}
    return [results[index] for index in range(len(calls))]


def docker(*arguments, asked=None):
    return subprocess.run(["sudo", "-n", "docker", *arguments], input=asked, check=True, capture_output=True, text=True).stdout


def main():
    found, head = faults(Path(sys.argv[1]), sys.argv[2], json.loads(sys.argv[3]))
    for fault in found[:20]:
        print(f"CANNOT BE PROVEN LATER: {fault}")
    print(f"{len(found)} faults in blocks 0 to {head}")
    return 1 if found else 0


if __name__ == "__main__":
    raise SystemExit(main())
