// Usage: pnpm tsx evm/policies/createPolicyWithOverlappingRules.ts

import { CdpClient } from "@coinbase/cdp-sdk";
import { parseEther, serializeTransaction } from "viem";
import { baseSepolia } from "viem/chains";
import "dotenv/config";

const cdp = new CdpClient();
const deniedAddress = "0x000000000000000000000000000000000000dEaD";
const allowedAddress = "0x0000000000000000000000000000000000000001";

const policy = await cdp.policies.createPolicy({
  policy: {
    scope: "account",
    description: "Accept small txns except to a denied address",
    rules: [
      {
        action: "accept",
        operation: "signEvmTransaction",
        criteria: [
          {
            type: "ethValue",
            operator: "<=",
            ethValue: parseEther("1").toString(),
          },
        ],
      },
      {
        action: "reject",
        operation: "signEvmTransaction",
        criteria: [
          { type: "evmAddress", operator: "in", addresses: [deniedAddress] },
        ],
      },
    ],
  },
});

const account = await cdp.evm.createAccount({ accountPolicy: policy.id });
console.log("Created account:", account.address, "with policy:", policy.id);

const transaction = (to: `0x${string}`) =>
  serializeTransaction({
    chainId: baseSepolia.id,
    type: "eip1559",
    to,
    value: parseEther("0.1"),
    gas: 21000n,
    maxFeePerGas: 20000000000n,
    maxPriorityFeePerGas: 1000000000n,
    nonce: 0,
  });

try {
  await cdp.evm.signTransaction({
    address: account.address,
    transaction: transaction(deniedAddress),
  });
  throw new Error("Denylisted transaction was unexpectedly signed");
} catch (error) {
  if (
    !(error instanceof Error) ||
    !("errorType" in error) ||
    error.errorType !== "policy_violation"
  ) {
    throw error;
  }
  console.log("Denylisted transaction rejected:", error);
}

const signed = await cdp.evm.signTransaction({
  address: account.address,
  transaction: transaction(allowedAddress),
});
console.log("Allowed transaction signed:", signed);
