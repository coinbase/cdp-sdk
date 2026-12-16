import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import {
  CreatePolicyBodySchema,
  UpdatePolicyBodySchema,
  PausePolicyBodySchema,
  Rule,
} from "./types.js";

const rule: Rule = {
  action: "reject",
  operation: "signEvmTransaction",
  criteria: [
    {
      type: "ethValue",
      ethValue: "1000000000000000000",
      operator: ">",
    },
  ],
};

const rules = (count: number): Rule[] => Array.from({ length: count }, () => rule);

describe.each([
  ["CreatePolicyBodySchema", CreatePolicyBodySchema, { scope: "account" }],
  ["UpdatePolicyBodySchema", UpdatePolicyBodySchema, {}],
] as const)("%s rules limit", (_name, schema, base) => {
  it.each([99, 100])("should accept %i rules", count => {
    const result = schema.parse({ ...base, rules: rules(count) });
    expect(result.rules).toHaveLength(count);
  });

  it("should reject 101 rules", () => {
    const result = schema.safeParse({ ...base, rules: rules(101) });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain("100");
  });
});

describe("PausePolicyBodySchema", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const scenarios: Record<string, { body: { resumeAt?: string }; success: boolean }> = {
    "accepts an indefinite pause": { body: {}, success: true },
    "accepts a future ISO timestamp": {
      body: { resumeAt: "2030-01-01T01:00:00Z" },
      success: true,
    },
    "accepts a future ISO timestamp with an offset": {
      body: { resumeAt: "2030-01-01T03:00:00+02:00" },
      success: true,
    },
    "rejects a past ISO timestamp": {
      body: { resumeAt: "2029-12-31T23:59:59Z" },
      success: false,
    },
    "rejects a non-ISO string": { body: { resumeAt: "tomorrow" }, success: false },
  };

  it.each(Object.entries(scenarios))("%s", (_name, { body, success }) => {
    const result = PausePolicyBodySchema.safeParse(body);
    expect(result.success).toBe(success);
    if (result.success) {
      expect(result.data).toStrictEqual(body);
    }
  });
});

describe("transfer rules", () => {
  const transferRule = (criteria: unknown[]) => ({
    action: "accept",
    operation: "transfer",
    criteria,
  });

  const validCriteria = {
    evmAddress: {
      type: "evmAddress",
      addresses: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
      operator: "in",
    },
    evmNetwork: { type: "evmNetwork", networks: ["base", "ethereum"], operator: "not in" },
    solAddress: {
      type: "solAddress",
      addresses: ["HpabPRRCFbBKSuJr5PdkVvQc85FyxyTWkFM2obBRSvHT"],
      operator: "in",
    },
    solNetwork: { type: "solNetwork", networks: ["solana"], operator: "not in" },
    transferAmount: {
      type: "transferAmount",
      currency: "usd",
      amount: "100.00",
      operator: ">",
    },
  };

  it.each(Object.entries(validCriteria))("should accept a %s criterion", (_type, criterion) => {
    const result = CreatePolicyBodySchema.safeParse({
      scope: "account",
      rules: [transferRule([criterion])],
    });
    expect(result.success).toBe(true);
  });

  it("should accept every criterion type in one rule", () => {
    const result = UpdatePolicyBodySchema.safeParse({
      rules: [transferRule(Object.values(validCriteria))],
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ["evmAddress", "signEvmTransaction"],
    ["solAddress", "signSolTransaction"],
  ] as const)("should reject 'not in' for %s only on transfer rules", (type, operation) => {
    const criterion = { ...validCriteria[type], operator: "not in" };
    const rule = transferRule([criterion]);

    expect(CreatePolicyBodySchema.safeParse({ scope: "account", rules: [rule] }).success).toBe(
      false,
    );
    expect(UpdatePolicyBodySchema.safeParse({ rules: [rule] }).success).toBe(false);
    expect(
      CreatePolicyBodySchema.safeParse({
        scope: "account",
        rules: [{ ...rule, operation }],
      }).success,
    ).toBe(true);
  });

  it.each([
    ["empty criteria", []],
    ["unknown network", [{ type: "evmNetwork", networks: ["not-a-chain"], operator: "in" }]],
    ["short evm address", [{ type: "evmAddress", addresses: ["0x123"], operator: "in" }]],
    [
      "solana address in evmAddress",
      [
        {
          type: "evmAddress",
          addresses: ["HpabPRRCFbBKSuJr5PdkVvQc85FyxyTWkFM2obBRSvHT"],
          operator: "in",
        },
      ],
    ],
    [
      "usdc currency",
      [{ type: "transferAmount", currency: "usdc", amount: "1.00", operator: ">" }],
    ],
    ["negative amount", [{ type: "transferAmount", currency: "usd", amount: "-1", operator: ">" }]],
    [
      "scientific notation amount",
      [{ type: "transferAmount", currency: "usd", amount: "1e3", operator: ">" }],
    ],
    [
      "leading zero amount",
      [{ type: "transferAmount", currency: "usd", amount: "01.00", operator: ">" }],
    ],
    [
      "in operator on transferAmount",
      [{ type: "transferAmount", currency: "usd", amount: "1.00", operator: "in" }],
    ],
    ["unknown criterion type", [{ type: "ethValue", ethValue: "1", operator: ">" }]],
  ])("should reject %s", (_name, criteria) => {
    const result = CreatePolicyBodySchema.safeParse({
      scope: "account",
      rules: [transferRule(criteria)],
    });
    expect(result.success).toBe(false);
  });

  it("should still reject an unknown operation", () => {
    const result = CreatePolicyBodySchema.safeParse({
      scope: "account",
      rules: [{ action: "accept", operation: "wire", criteria: [validCriteria.transferAmount] }],
    });
    expect(result.success).toBe(false);
  });
});
