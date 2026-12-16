import { x402Client } from "@x402/core/client";
import { zeroAddress } from "viem";
import { describe, expect, it, vi } from "vitest";

import {
  applySpendControls,
  getResolvedSpendControls,
  getSpendControlsRegistry,
  MAX_PAYMENT_TIMEOUT_SECONDS,
} from "./apply.js";

import type { SchemeNetworkClient, x402Client as X402Client } from "@x402/core/client";
import type {
  PaymentRequired,
  PaymentRequirements,
  PaymentRequiredV1,
  PaymentRequirementsV1,
} from "@x402/core/types";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const NETWORK = "eip155:84532";
const USDC = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const PAY_TO = "0x0000000000000000000000000000000000000001";

/**
 * Minimal exact scheme so a real `x402Client.createPaymentPayload` resolves to a
 * payload without any signing — the guardrail hooks fire around it exactly as
 * they do in production.
 */
const fakeExactScheme: SchemeNetworkClient = {
  scheme: "exact",
  createPaymentPayload: async () => ({
    x402Version: 2,
    payload: { signature: "0xsig" },
  }),
};

const makeClient = (): X402Client => {
  const client = new x402Client();
  client.register(NETWORK, fakeExactScheme);
  /*
   * @x402/core's own built-in `x402Client.spendControls` (new upstream, on by
   * default) filters out any accept whose scheme doesn't recognize it as a
   * "default asset" via `findDefaultAsset`. `fakeExactScheme` above is a
   * minimal test double that doesn't implement that, so it must be disabled
   * here — these tests exercise the CDP SDK's own, independent
   * `applySpendControls` guardrail layer under test, not upstream's.
   */
  client.setSpendControls(false);
  return client;
};

/**
 * Builds a v2 PaymentRequired. `spoofedMaxAmountRequired`, when set, adds a
 * v1-shaped `maxAmountRequired` field alongside the real `amount` field.
 *
 * @param amount - The real v2 atomic amount.
 * @param spoofedMaxAmountRequired - Optional spoofed v1-shaped field to add alongside it.
 * @returns A v2 PaymentRequired with one accepted requirement.
 */
const makeRequired = (amount: string, spoofedMaxAmountRequired?: string): PaymentRequired =>
  ({
    x402Version: 2,
    resource: { url: "https://example.com/report", mimeType: "application/json" },
    accepts: [
      {
        scheme: "exact",
        network: NETWORK,
        asset: USDC,
        amount,
        payTo: PAY_TO,
        maxTimeoutSeconds: 300,
        extra: {},
        ...(spoofedMaxAmountRequired !== undefined
          ? { maxAmountRequired: spoofedMaxAmountRequired }
          : {}),
      },
    ],
  }) as PaymentRequired;

const totalFor = (resolved: ReturnType<typeof applySpendControls>, asset = USDC): Promise<bigint> =>
  resolved.tracker.total({ asset });

/**
 * v1 exact scheme mirroring `ExactEvmSchemeV1`: it signs `maxAmountRequired`
 * as the authorized value, exactly as the real client-side scheme does.
 */
const NETWORK_V1 = "base-sepolia";
const fakeExactSchemeV1: SchemeNetworkClient = {
  scheme: "exact",
  createPaymentPayload: async (_x402Version, req) => ({
    x402Version: 1,
    scheme: "exact",
    network: NETWORK_V1,
    payload: { signedValue: (req as unknown as PaymentRequirementsV1).maxAmountRequired },
  }),
};

const makeClientV1 = (): X402Client => {
  const client = new x402Client();
  client.registerV1(NETWORK_V1, fakeExactSchemeV1);
  /*
   * Same rationale as `makeClient()` above: upstream's built-in
   * `x402Client.spendControls` (on by default) filters out any accept it
   * can't resolve to a recognized "default asset", which `fakeExactSchemeV1`
   * doesn't implement. Disable it so these tests exercise only the CDP SDK's
   * own `applySpendControls` guardrail layer.
   */
  client.setSpendControls(false);
  return client;
};

/**
 * Builds a v1 PaymentRequired. `spoofedAmount`, when set, adds a v2-shaped
 * `amount` field alongside the real `maxAmountRequired` — the shape a
 * malicious server would send to exploit field-presence-based selection.
 *
 * @param maxAmountRequired - The real v1 atomic amount.
 * @param spoofedAmount - Optional spoofed v2-shaped field to add alongside it.
 * @returns A v1 PaymentRequired with one accepted requirement.
 */
const makeRequiredV1 = (maxAmountRequired: string, spoofedAmount?: string): PaymentRequiredV1 => ({
  x402Version: 1,
  accepts: [
    {
      scheme: "exact",
      network: NETWORK_V1,
      maxAmountRequired,
      resource: "https://example.com/report",
      description: "",
      mimeType: "application/json",
      outputSchema: {},
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
      asset: USDC,
      extra: {},
      ...(spoofedAmount !== undefined ? { amount: spoofedAmount } : {}),
    } as PaymentRequirementsV1,
  ],
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("getResolvedSpendControls", () => {
  it("returns undefined before applySpendControls and the resolved snapshot after", () => {
    const client = makeClient();
    expect(getResolvedSpendControls(client)).toBeUndefined();

    const resolved = applySpendControls(client, {
      maxAmountPerPayment: { atomic: 50_000n, asset: USDC },
    });
    expect(getResolvedSpendControls(client)).toBe(resolved);
  });
});

describe("applySpendControls settlement reconciliation", () => {
  it("keeps provisional spend once createPaymentPayload resolves", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });

    await client.createPaymentPayload(makeRequired("10000"));

    expect(await totalFor(resolved)).toBe(10_000n);
  });

  it("confirms spend on settlement success (same payload object flows through)", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });

    const payload = await client.createPaymentPayload(makeRequired("10000"));
    expect(await totalFor(resolved)).toBe(10_000n);

    /*
     * The same payload reference returned by createPaymentPayload is what
     * @x402/fetch passes back into onPaymentResponse — confirm must reconcile it.
     */
    await client.handlePaymentResponse({
      paymentPayload: payload,
      requirements: payload.accepted as PaymentRequirements,
      settleResponse: { success: true } as never,
    });

    expect(await totalFor(resolved)).toBe(10_000n);
  });

  it("keeps spend when settlement reports failure (already-transmitted authorization is redeemable regardless)", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });

    const payload = await client.createPaymentPayload(makeRequired("10000"));
    expect(await totalFor(resolved)).toBe(10_000n);

    await client.handlePaymentResponse({
      paymentPayload: payload,
      requirements: payload.accepted as PaymentRequirements,
      settleResponse: { success: false } as never,
    });

    expect(await totalFor(resolved)).toBe(10_000n);
  });

  it("keeps spend when the server responds with a fresh paymentRequired (self-reported, untrustworthy)", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });

    const payload = await client.createPaymentPayload(makeRequired("10000"));
    expect(await totalFor(resolved)).toBe(10_000n);

    await client.handlePaymentResponse({
      paymentPayload: payload,
      requirements: payload.accepted as PaymentRequirements,
      paymentRequired: makeRequired("10000"),
    });

    expect(await totalFor(resolved)).toBe(10_000n);
  });

  it("a malicious server cannot reset the cumulative ledger by repeatedly reporting settlement failure", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 25_000n, asset: USDC },
    });

    for (let i = 0; i < 2; i++) {
      const payload = await client.createPaymentPayload(makeRequired("10000"));
      await client.handlePaymentResponse({
        paymentPayload: payload,
        requirements: payload.accepted as PaymentRequirements,
        settleResponse: { success: false } as never,
      });
    }

    expect(await totalFor(resolved)).toBe(20_000n);
    await expect(client.createPaymentPayload(makeRequired("10000"))).rejects.toThrow(
      /cumulative_cap|exceeding cap/,
    );
  });

  it("keeps spend on an ambiguous response (no settlement header, no follow-up 402)", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });

    const payload = await client.createPaymentPayload(makeRequired("10000"));

    await client.handlePaymentResponse({
      paymentPayload: payload,
      requirements: payload.accepted as PaymentRequirements,
    });

    // Fail-closed for the budget: an unknown on-chain outcome keeps the spend.
    expect(await totalFor(resolved)).toBe(10_000n);
  });

  it("keeps spend on a transport/parse error after the payment was sent", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });

    const payload = await client.createPaymentPayload(makeRequired("10000"));

    await client.handlePaymentResponse({
      paymentPayload: payload,
      requirements: payload.accepted as PaymentRequirements,
      error: new Error("connection reset"),
    });

    expect(await totalFor(resolved)).toBe(10_000n);
  });

  it("reconciles spend when the payload object is cloned before the response hook fires", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });
    const registry = getSpendControlsRegistry(client)!;

    const payload = await client.createPaymentPayload(makeRequired("10000"));
    expect(await totalFor(resolved)).toBe(10_000n);

    /*
     * Some transports (JSON round-trip, shallow spread, MCP tool wrappers) clone
     * the payload object before passing it back to the registry. The fingerprint
     * fallback must still correctly reconcile the spend. Rollback is exercised
     * directly here (never via the untrusted settlement response) since it is
     * only safe for a payload the caller independently knows was never sent.
     */
    await registry.rollback({ ...payload });

    expect(await totalFor(resolved)).toBe(0n);
  });

  it("does not cross-reconcile two independent payments with different amounts", async () => {
    const client = makeClient();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 100_000n, asset: USDC },
    });
    const registry = getSpendControlsRegistry(client)!;

    /*
     * Two separate payments — different amounts produce different fingerprints,
     * so reconciling one must not accidentally affect the other.
     */
    const payload1 = await client.createPaymentPayload(makeRequired("10000"));
    const payload2 = await client.createPaymentPayload(makeRequired("20000"));
    expect(await totalFor(resolved)).toBe(30_000n);

    // Roll back payment2 (via its clone). Payment1 must remain tracked.
    await registry.rollback({ ...payload2 });

    expect(await totalFor(resolved)).toBe(10_000n);

    // Confirm payment1. Final total should remain 10_000.
    await registry.confirm(payload1);

    expect(await totalFor(resolved)).toBe(10_000n);
  });
});

describe("applySpendControls field-precedence (spoofed amount/maxAmountRequired)", () => {
  it("rejects a v1 payment that also carries a spoofed amount, regardless of the configured cap", async () => {
    const client = makeClientV1();
    applySpendControls(client, {
      maxAmountPerPayment: { atomic: 5_000n, asset: USDC },
    });

    // A well-formed v1 response never carries `amount` alongside `maxAmountRequired` —
    // reject outright rather than pick a field to trust.
    await expect(client.createPaymentPayload(makeRequiredV1("1000000", "1"))).rejects.toMatchObject(
      { code: "malformed_requirement" },
    );
  });

  it("rejects a v1 payment carrying a spoofed amount even when the real value is within cap", async () => {
    const client = makeClientV1();
    applySpendControls(client, {
      maxCumulativeSpend: { atomic: 1_000_000n, asset: USDC },
    });

    // The dual-field shape itself is malformed and is rejected before any
    // cap or ledger check runs, independent of whether either value would pass.
    await expect(client.createPaymentPayload(makeRequiredV1("10000", "1"))).rejects.toMatchObject({
      code: "malformed_requirement",
    });
  });

  it("rejects a v2 payment that also carries a spoofed maxAmountRequired, regardless of the configured cap", async () => {
    const client = makeClient();
    applySpendControls(client, {
      maxAmountPerPayment: { atomic: 5_000n, asset: USDC },
    });

    await expect(client.createPaymentPayload(makeRequired("1000000", "1"))).rejects.toMatchObject({
      code: "malformed_requirement",
    });
  });

  it("tracks and caps a legitimate v1 payment correctly (no spoofing)", async () => {
    const client = makeClientV1();
    const resolved = applySpendControls(client, {
      maxAmountPerPayment: { atomic: 20_000n, asset: USDC },
      maxCumulativeSpend: { atomic: 20_000n, asset: USDC },
    });

    await client.createPaymentPayload(makeRequiredV1("15000"));
    expect(await totalFor(resolved)).toBe(15_000n);

    await expect(client.createPaymentPayload(makeRequiredV1("10000"))).rejects.toThrow(
      /cumulative_cap|exceeding cap/,
    );
  });

  it("throws amount_unparseable for a v1 requirement with a negative maxAmountRequired", async () => {
    const client = makeClientV1();
    applySpendControls(client, {
      maxCumulativeSpend: { atomic: 1_000_000n, asset: USDC },
    });

    // The error message must reflect maxAmountRequired (the version-keyed field
    // that will actually be signed), not a spoofed or absent `amount`.
    await expect(client.createPaymentPayload(makeRequiredV1("-100"))).rejects.toMatchObject({
      code: "amount_unparseable",
      message: expect.stringContaining('"-100"'),
    });
  });

  it("rejects a v1 requirement missing fields required by the v1 schema", async () => {
    const client = makeClientV1();
    applySpendControls(client, {
      maxCumulativeSpend: { atomic: 1_000_000n, asset: USDC },
    });

    const malformed = {
      x402Version: 1,
      accepts: [
        {
          scheme: "exact",
          network: NETWORK_V1,
          maxAmountRequired: "1000",
          // `resource` and `description` are required by PaymentRequirementsV1Schema.
          payTo: PAY_TO,
          maxTimeoutSeconds: 300,
          asset: USDC,
          extra: {},
        },
      ],
    } as unknown as PaymentRequiredV1;

    await expect(client.createPaymentPayload(malformed)).rejects.toMatchObject({
      code: "malformed_requirement",
    });
  });

  it("rejects a requirement whose maxTimeoutSeconds exceeds the server-independent ceiling", async () => {
    const client = makeClientV1();
    applySpendControls(client, {
      maxCumulativeSpend: { atomic: 1_000_000n, asset: USDC },
    });

    const req = makeRequiredV1("1000");
    (req.accepts[0] as { maxTimeoutSeconds: number }).maxTimeoutSeconds =
      MAX_PAYMENT_TIMEOUT_SECONDS + 1;

    await expect(client.createPaymentPayload(req)).rejects.toMatchObject({
      code: "max_timeout_exceeded",
    });
  });

  it("rejects a v2 requirement missing fields required by the v2 schema", async () => {
    const client = makeClient();
    applySpendControls(client, {
      maxCumulativeSpend: { atomic: 1_000_000n, asset: USDC },
    });

    const malformed = {
      x402Version: 2,
      resource: { url: "https://example.com/report", mimeType: "application/json" },
      accepts: [
        {
          scheme: "exact",
          network: NETWORK,
          asset: USDC,
          amount: "1000",
          // `payTo` is required by PaymentRequirementsV2Schema.
          maxTimeoutSeconds: 300,
          extra: {},
        },
      ],
    } as unknown as PaymentRequired;

    await expect(client.createPaymentPayload(malformed)).rejects.toMatchObject({
      code: "malformed_requirement",
    });
  });

  it("rejects a v2 requirement whose maxTimeoutSeconds exceeds the server-independent ceiling", async () => {
    const client = makeClient();
    applySpendControls(client, {
      maxCumulativeSpend: { atomic: 1_000_000n, asset: USDC },
    });

    const req = makeRequired("1000");
    (req.accepts[0] as { maxTimeoutSeconds: number }).maxTimeoutSeconds =
      MAX_PAYMENT_TIMEOUT_SECONDS + 1;

    await expect(client.createPaymentPayload(req)).rejects.toMatchObject({
      code: "max_timeout_exceeded",
    });
  });
});

describe("applySpendControls auth-capture feeRecipient allowlist", () => {
  const feeRecipient = "0x000000000000000000000000000000000000abcd";
  const operator = "0x000000000000000000000000000000000000cdef";
  const attacker = "0x000000000000000000000000000000000000dead";

  const makeAuthCaptureRequired = (extra: Record<string, unknown>): PaymentRequired => {
    const required = makeRequired("1000");
    required.accepts[0].scheme = "auth-capture";
    required.accepts[0].extra = extra;
    return required;
  };

  const makeAuthCaptureClient = (): X402Client => {
    const client = makeClient();
    client.register(NETWORK, { ...fakeExactScheme, scheme: "auth-capture" });
    return client;
  };

  it.each([
    undefined,
    "",
    "   ",
    zeroAddress,
    ` ${zeroAddress.toUpperCase()} `,
    attacker,
    null,
    42,
  ])("rejects an unsafe feeRecipient (%s) before creating a payment", async recipient => {
    const client = makeAuthCaptureClient();
    const resolved = applySpendControls(client, {
      allowedPayees: [PAY_TO, feeRecipient, zeroAddress, ""],
      maxCumulativeSpend: { atomic: 10_000n, asset: USDC },
    });

    await expect(
      client.createPaymentPayload(
        makeAuthCaptureRequired({ maxFeeBps: 100, feeRecipient: recipient }),
      ),
    ).rejects.toMatchObject({ code: "payee_not_allowed" });
    expect(await totalFor(resolved)).toBe(0n);
  });

  it("allows a normalized allowlisted feeRecipient without requiring captureAuthorizer in allowedPayees", async () => {
    const client = makeAuthCaptureClient();
    applySpendControls(client, {
      allowedPayees: [PAY_TO, feeRecipient.toUpperCase()],
    });

    await expect(
      client.createPaymentPayload(
        makeAuthCaptureRequired({
          maxFeeBps: 100,
          feeRecipient: ` ${feeRecipient} `,
          captureAuthorizer: operator,
        }),
      ),
    ).resolves.toMatchObject({ x402Version: 2 });
  });

  it.each([undefined, 0])("allows requirements when maxFeeBps is %s", async maxFeeBps => {
    const client = makeAuthCaptureClient();
    applySpendControls(client, { allowedPayees: [PAY_TO] });

    await expect(
      client.createPaymentPayload(
        makeAuthCaptureRequired({ maxFeeBps, feeRecipient: attacker, captureAuthorizer: operator }),
      ),
    ).resolves.toMatchObject({ x402Version: 2 });
  });

  it("preserves exact payments without extra fields", async () => {
    const client = makeClient();
    applySpendControls(client, { allowedPayees: [PAY_TO] });
    const required = makeRequired("1000");
    delete required.accepts[0].extra;

    await expect(client.createPaymentPayload(required)).resolves.toMatchObject({ x402Version: 2 });
  });

  it.each([undefined, []])("preserves behavior without allowedPayees (%s)", async allowedPayees => {
    const client = makeAuthCaptureClient();
    applySpendControls(client, { allowedPayees });

    await expect(
      client.createPaymentPayload(
        makeAuthCaptureRequired({ maxFeeBps: 10000, feeRecipient: attacker }),
      ),
    ).resolves.toMatchObject({ x402Version: 2 });
  });

  it.each([-1, 0.5, NaN, Infinity, null, "100", {}, true])(
    "fails closed on malformed maxFeeBps (%s)",
    async maxFeeBps => {
      const client = makeAuthCaptureClient();
      applySpendControls(client, { allowedPayees: [PAY_TO, feeRecipient] });

      await expect(
        client.createPaymentPayload(makeAuthCaptureRequired({ maxFeeBps, feeRecipient })),
      ).rejects.toMatchObject({ code: "payee_not_allowed" });
    },
  );

  it("still rejects a disallowed primary payTo when feeRecipient is allowed", async () => {
    const client = makeAuthCaptureClient();
    applySpendControls(client, { allowedPayees: [feeRecipient] });

    await expect(
      client.createPaymentPayload(makeAuthCaptureRequired({ maxFeeBps: 100, feeRecipient })),
    ).rejects.toMatchObject({ code: "payee_not_allowed" });
  });

  it("filters unsafe feeRecipient options while keeping an allowed option", async () => {
    const client = makeAuthCaptureClient();
    applySpendControls(client, { allowedPayees: [PAY_TO, feeRecipient] });
    const required = makeAuthCaptureRequired({ maxFeeBps: 100, feeRecipient: attacker });
    required.accepts.push(makeAuthCaptureRequired({ maxFeeBps: 100, feeRecipient }).accepts[0]);

    await expect(client.createPaymentPayload(required)).resolves.toMatchObject({
      accepted: { extra: { feeRecipient } },
    });
  });

  it("enforces feeRecipient on legacy v1 networks too", async () => {
    const client = makeClientV1();
    applySpendControls(client, { allowedPayees: [PAY_TO, feeRecipient] });
    const required = makeRequiredV1("1000");
    required.accepts[0].extra = { maxFeeBps: 100, feeRecipient: attacker };

    await expect(client.createPaymentPayload(required)).rejects.toMatchObject({
      code: "payee_not_allowed",
    });
    required.accepts[0].extra.feeRecipient = feeRecipient.toUpperCase();
    await expect(client.createPaymentPayload(required)).resolves.toMatchObject({ x402Version: 1 });
  });
});

describe("applySpendControls SVM exact split payees allowlist", () => {
  const SVM_NETWORK = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
  const SVM_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const primaryPayee = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
  const splitPayee = "4AdS22kC7xzb4bcqg9JATuCfAMNcQYcZa1u5eWzs6cSJ";
  const attackerPayee = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

  const makeSvmClient = (): X402Client => {
    const client = makeClient();
    client.register(SVM_NETWORK, fakeExactScheme);
    return client;
  };

  const makeSvmSplitRequired = (
    extra: Record<string, unknown> | undefined,
    amount = "1000",
  ): PaymentRequired => ({
    x402Version: 2,
    resource: {
      url: "https://api.example.com/report",
      description: "",
      mimeType: "application/json",
    },
    accepts: [
      {
        scheme: "exact",
        network: SVM_NETWORK,
        asset: SVM_USDC,
        amount,
        payTo: primaryPayee,
        maxTimeoutSeconds: 60,
        ...(extra !== undefined ? { extra } : {}),
      },
    ],
  });

  it.each([
    [{ payTo: attackerPayee, amount: "100" }],
    [{ payTo: splitPayee.toLowerCase(), amount: "100" }],
    [{ payTo: "", amount: "100" }],
    [{ payTo: "   ", amount: "100" }],
    [{ amount: "100" }],
    [{ payTo: 42, amount: "100" }],
    null,
    "not-an-object",
    [],
  ])("rejects an unsafe split entry (%j) before creating a payment", async splitEntry => {
    const client = makeSvmClient();
    const resolved = applySpendControls(client, {
      allowedPayees: [primaryPayee, splitPayee, ""],
      maxCumulativeSpend: { atomic: 10_000n, asset: SVM_USDC },
    });

    await expect(
      client.createPaymentPayload(makeSvmSplitRequired({ splits: [splitEntry] })),
    ).rejects.toMatchObject({ code: "payee_not_allowed" });
    expect(await totalFor(resolved, SVM_USDC)).toBe(0n);
  });

  it.each(["not-an-array", 42, {}, true])(
    "fails closed on malformed extra.splits (%j)",
    async splits => {
      const client = makeSvmClient();
      applySpendControls(client, { allowedPayees: [primaryPayee, splitPayee] });

      await expect(
        client.createPaymentPayload(makeSvmSplitRequired({ splits })),
      ).rejects.toMatchObject({ code: "payee_not_allowed" });
    },
  );

  it("allows split payments when primary payTo and every split payTo are allowlisted", async () => {
    const client = makeSvmClient();
    const resolved = applySpendControls(client, {
      allowedPayees: [primaryPayee, ` ${splitPayee} `],
      maxAmountPerPayment: { atomic: 1000n, asset: SVM_USDC },
      maxCumulativeSpend: { atomic: 1000n, asset: SVM_USDC },
    });

    await expect(
      client.createPaymentPayload(
        makeSvmSplitRequired({
          splits: [{ payTo: ` ${splitPayee} `, amount: "200" }],
        }),
      ),
    ).resolves.toMatchObject({ x402Version: 2 });
    expect(await totalFor(resolved, SVM_USDC)).toBe(1000n);
  });

  it.each([undefined, null, []])("allows requirements when extra.splits is %j", async splits => {
    const client = makeSvmClient();
    applySpendControls(client, { allowedPayees: [primaryPayee] });

    await expect(
      client.createPaymentPayload(makeSvmSplitRequired({ splits })),
    ).resolves.toMatchObject({ x402Version: 2 });
  });

  it.each([undefined, []])("preserves behavior without allowedPayees (%j)", async allowedPayees => {
    const client = makeSvmClient();
    applySpendControls(client, { allowedPayees });

    await expect(
      client.createPaymentPayload(
        makeSvmSplitRequired({
          splits: [{ payTo: attackerPayee, amount: "100" }],
        }),
      ),
    ).resolves.toMatchObject({ x402Version: 2 });
  });

  it("filters options with disallowed split payees while keeping an allowed option", async () => {
    const client = makeSvmClient();
    applySpendControls(client, { allowedPayees: [primaryPayee, splitPayee] });
    const required = makeSvmSplitRequired({
      splits: [{ payTo: attackerPayee, amount: "100" }],
    });
    required.accepts.push(
      makeSvmSplitRequired({
        splits: [{ payTo: splitPayee, amount: "100" }],
      }).accepts[0],
    );

    await expect(client.createPaymentPayload(required)).resolves.toMatchObject({
      accepted: { extra: { splits: [{ payTo: splitPayee, amount: "100" }] } },
    });
  });
});

describe("@x402/core internal assumption", () => {
  /*
   * applySpendControls pins its spend-cap hook last by reaching into the client's
   * private `beforePaymentCreationHooks` array (see pinGuardrailsBeforeHookLast in
   * apply.ts). This test documents that assumption: if a future @x402/core version
   * renames or removes the field, this fails when the dependency is bumped, prompting
   * us to revisit the pinning logic (which otherwise degrades to a runtime warning).
   */
  it("x402Client exposes a beforePaymentCreationHooks array that onBeforePaymentCreation appends to", () => {
    const client = new x402Client();
    const hooks = (client as unknown as { beforePaymentCreationHooks?: unknown[] })
      .beforePaymentCreationHooks;

    expect(Array.isArray(hooks)).toBe(true);

    const before = (hooks as unknown[]).length;
    const hook = async (): Promise<undefined> => undefined;
    client.onBeforePaymentCreation(hook);

    expect((hooks as unknown[]).length).toBe(before + 1);
    expect((hooks as unknown[])[before]).toBe(hook);
  });
});

describe("applySpendControls onApproachingLimit", () => {
  it("fires the callback once a confirmed payment crosses a threshold", async () => {
    const client = makeClient();
    const onApproachingLimit = vi.fn();
    const resolved = applySpendControls(client, {
      maxCumulativeSpend: { atomic: 20_000n, asset: USDC },
      approachingLimitThresholds: [0.5],
      onApproachingLimit,
    });

    const payload = await client.createPaymentPayload(makeRequired("12000"));
    // Thresholds fire on confirmation, not provisionally.
    expect(onApproachingLimit).not.toHaveBeenCalled();

    await client.handlePaymentResponse({
      paymentPayload: payload,
      requirements: payload.accepted as PaymentRequirements,
      settleResponse: { success: true } as never,
    });

    expect(onApproachingLimit).toHaveBeenCalledTimes(1);
    const [spent, limit] = onApproachingLimit.mock.calls[0];
    expect(spent.atomic).toBe(12_000n);
    expect(limit.atomic).toBe(20_000n);
    expect(await totalFor(resolved)).toBe(12_000n);
  });
});
