// Usage: pnpm tsx custodial/policies/createTransferPolicy.ts
//
// groupType: "entity" can only be used with custodial transfer rules.
// Transfer rules are accepted only in the entity policy group; omitting groupType
// targets the default project group, where the request is rejected.

import { CdpClient } from "@coinbase/cdp-sdk";
import "dotenv/config";

import { safePrettyPrint } from "../../safePrettyPrint.js";

const cdp = new CdpClient({ basePath: process.env.CDP_BASE_PATH });

const policy = await cdp.policies.createPolicy({
  groupType: "entity",
  policy: {
    scope: "account",
    description: "Custodial transfer limits",
    // Within this policy, a matching reject overrides a matching accept regardless of rule order.
    rules: [
      {
        action: "reject",
        operation: "transfer",
        criteria: [
          {
            type: "transferAmount",
            currency: "usd",
            amount: "10000.00",
            operator: ">",
          },
        ],
      },
      {
        action: "accept",
        operation: "transfer",
        criteria: [
          {
            type: "transferAmount",
            currency: "usd",
            amount: "1000.00",
            operator: "<=",
          },
          {
            type: "evmNetwork",
            networks: ["base"],
            operator: "in",
          },
          {
            type: "evmAddress",
            addresses: ["0x000000000000000000000000000000000000dEaD"],
            operator: "in",
          },
        ],
      },
    ],
  },
});

try {
  console.log("Created entity transfer policy:", policy.id);
  const fetched = await cdp.policies.getPolicyById({
    id: policy.id,
    groupType: "entity",
  });
  console.log("Fetched policy rule count:", fetched.rules.length);
  safePrettyPrint(fetched);
} finally {
  await cdp.policies.deletePolicy({ id: policy.id, groupType: "entity" });
  console.log("Deleted policy:", policy.id);
}
