// Usage: pnpm tsx custodial/policies/applyAccountPolicy.ts
//
// groupType: "entity" can only be used with custodial transfer rules.
// Apply entity policies to custodial accounts with cdp.accounts.updatePolicy.

import { CdpClient } from "@coinbase/cdp-sdk";
import { randomUUID } from "node:crypto";
import "dotenv/config";

import { safePrettyPrint } from "../../safePrettyPrint.js";

const cdp = new CdpClient({ basePath: process.env.CDP_BASE_PATH });

const policy = await cdp.policies.createPolicy({
  groupType: "entity",
  policy: {
    scope: "account",
    description: "Custodial account transfer limit",
    rules: [
      {
        action: "reject",
        operation: "transfer",
        criteria: [
          {
            type: "transferAmount",
            currency: "usd",
            amount: "1000.00",
            operator: ">",
          },
        ],
      },
    ],
  },
});

try {
  console.log("Created entity transfer policy:", policy.id);
  const account = await cdp.accounts.createAccount({
    idempotencyKey: randomUUID(),
    name: `example-${randomUUID().slice(0, 8)}`,
  });
  console.log("Created account:", account.accountId);

  try {
    await cdp.accounts.updatePolicy({
      accountId: account.accountId,
      accountPolicyId: policy.id,
      idempotencyKey: randomUUID(),
    });
    const applied = await cdp.accounts.getPolicy({
      accountId: account.accountId,
    });
    console.log("Applied account policy:");
    safePrettyPrint(applied);
  } finally {
    await cdp.accounts.deletePolicy({
      accountId: account.accountId,
      idempotencyKey: randomUUID(),
    });
    console.log("Removed account policy binding.");
  }

  const removed = await cdp.accounts.getPolicy({
    accountId: account.accountId,
  });
  console.log("Account policy after removal:");
  safePrettyPrint(removed);
} finally {
  // A bound policy cannot be deleted while it is in use.
  await cdp.policies.deletePolicy({ id: policy.id, groupType: "entity" });
  console.log("Deleted policy:", policy.id);
}
