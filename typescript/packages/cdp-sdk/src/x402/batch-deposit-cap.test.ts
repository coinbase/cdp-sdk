import { describe, expect, it, vi } from "vitest";

import { BatchSettlementEvmScheme } from "@x402/evm/batch-settlement/client";
import { withBatchDepositCap, withBatchDepositCapStrategy } from "./batch-deposit-cap.js";
import { SpendTracker } from "./guardrails/spend-tracker.js";
import { SpendControlError } from "./guardrails/types.js";

import type { ResolvedSpendControls } from "./guardrails/apply.js";
import type { ClientEvmSigner } from "@x402/evm";
import type { PaymentRequirements, SchemeNetworkClient } from "@x402/core/types";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const OTHER_ASSET = "0x0000000000000000000000000000000000000001";

const makeRequirements = (overrides: Partial<PaymentRequirements> = {}): PaymentRequirements => ({
  scheme: "batch-settlement",
  network: "eip155:8453",
  asset: USDC,
  amount: "1000",
  payTo: "0x1111111111111111111111111111111111111111",
  maxTimeoutSeconds: 300,
  extra: {},
  ...overrides,
});

const makeScheme = (
  impl?: SchemeNetworkClient["createPaymentPayload"],
  findDefaultAsset?: SchemeNetworkClient["findDefaultAsset"],
) => {
  const createPaymentPayload = vi.fn(
    impl ??
      (async () => ({
        x402Version: 2,
        payload: { type: "voucher" },
      })),
  );
  const refund = vi.fn();
  const scheme: SchemeNetworkClient & { refund: typeof refund } = {
    scheme: "batch-settlement",
    createPaymentPayload,
    findDefaultAsset,
    refund,
  };
  return { scheme, createPaymentPayload, refund };
};

const makeResolvedControls = (
  overrides: Partial<ResolvedSpendControls> = {},
): ResolvedSpendControls =>
  Object.freeze({
    allowedNetworks: new Set(),
    allowedAssets: new Set(),
    allowedPayees: new Set(),
    approachingLimitThresholds: [0.8, 0.95],
    tracker: new SpendTracker(),
    ...overrides,
  });

describe("withBatchDepositCap", () => {
  describe("with maxAmountPerPayment", () => {
    it("injects context.maxAmountPerPayment from spendControls", async () => {
      const { scheme, createPaymentPayload } = makeScheme();
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({ maxAmountPerPayment: { atomic: 2_500_000n } }),
      });

      await wrapped.createPaymentPayload(2, makeRequirements(), { extensions: { a: 1 } });

      expect(createPaymentPayload).toHaveBeenCalledWith(2, makeRequirements(), {
        extensions: { a: 1 },
        maxAmountPerPayment: "2500000",
      });
    });

    it("rejects a deposit payload exceeding depositMultiplier × maxAmountPerPayment", async () => {
      const { scheme } = makeScheme(async () => ({
        x402Version: 2,
        payload: { type: "deposit", deposit: { amount: "5001" } },
      }));
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () => makeResolvedControls({ maxAmountPerPayment: { atomic: 1_000n } }),
      });

      await expect(wrapped.createPaymentPayload(2, makeRequirements())).rejects.toMatchObject({
        name: "SpendControlError",
        code: "per_payment_cap",
        details: { attempted: "5001", limit: "5000", asset: USDC },
      });
    });

    it("honors a custom depositMultiplier", async () => {
      const { scheme } = makeScheme(async () => ({
        x402Version: 2,
        payload: { type: "deposit", deposit: { amount: "3000" } },
      }));
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () => makeResolvedControls({ maxAmountPerPayment: { atomic: 1_000n } }),
        depositMultiplier: 3,
      });

      await expect(wrapped.createPaymentPayload(2, makeRequirements())).resolves.toBeDefined();
    });

    it.each([2.5, 0, -1])(
      "rejects invalid depositMultiplier %s during initialization",
      depositMultiplier => {
        const { scheme } = makeScheme();

        expect(() => withBatchDepositCap(scheme, { depositMultiplier })).toThrow(
          `batch-settlement depositMultiplier must be a positive integer, got ${depositMultiplier}.`,
        );
      },
    );

    it("falls back to default deposit cap when maxAmountPerPayment is scoped to another asset", async () => {
      const { scheme, createPaymentPayload } = makeScheme(undefined, () => ({
        address: USDC,
        decimals: 6,
        symbol: "USDC",
      }));
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({
            maxAmountPerPayment: { atomic: 500n, asset: OTHER_ASSET },
          }),
      });

      await wrapped.createPaymentPayload(2, makeRequirements({ asset: USDC }));

      // Default $1 per payment (1_000_000 atomic) -> $5 deposit cap
      expect(createPaymentPayload).toHaveBeenCalledWith(2, makeRequirements({ asset: USDC }), {
        maxAmountPerPayment: "1000000",
      });
    });
  });

  describe("with maxCumulativeSpend", () => {
    it("caps deposits to the remaining cumulative budget when only maxCumulativeSpend is set", async () => {
      const tracker = new SpendTracker();
      // Prior spend of 4_000 plus current request of 1_000 (recorded by beforeHook) -> 6_000 remaining
      await tracker.record({
        atomicAmount: 4_000n,
        asset: USDC.toLowerCase(),
        network: "eip155:8453",
        payTo: "0x1111111111111111111111111111111111111111",
      });
      await tracker.record({
        atomicAmount: 1_000n,
        asset: USDC.toLowerCase(),
        network: "eip155:8453",
        payTo: "0x1111111111111111111111111111111111111111",
      });

      const { scheme, createPaymentPayload } = makeScheme(async () => ({
        x402Version: 2,
        payload: { type: "deposit", deposit: { amount: "6001" } },
      }));
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({
            maxCumulativeSpend: { atomic: 10_000n, asset: USDC },
            tracker,
          }),
      });

      await expect(
        wrapped.createPaymentPayload(2, makeRequirements({ amount: "1000" })),
      ).rejects.toMatchObject({
        name: "SpendControlError",
        code: "cumulative_cap",
        details: { attempted: "6001", limit: "6000" },
      });

      // 6_000 / 5 = 1_200 passed as context hint
      expect(createPaymentPayload).toHaveBeenCalledWith(2, makeRequirements({ amount: "1000" }), {
        maxAmountPerPayment: "1200",
      });
    });

    it("keeps the exact atomic ceiling when the remaining budget is not a multiple of the multiplier", async () => {
      const tracker = new SpendTracker();
      // Only the current request (1_001) is in the ledger, so the remaining budget is 1_001.
      await tracker.record({
        atomicAmount: 1_001n,
        asset: USDC.toLowerCase(),
        network: "eip155:8453",
        payTo: "0x1111111111111111111111111111111111111111",
      });
      // Mimics upstream: deposit = clamp(max(minDeposit ?? 5 × request, needed), maxAmountPerPayment × 5).
      const { scheme, createPaymentPayload } = makeScheme(async (_version, requirements, ctx) => {
        const request = BigInt(requirements.amount);
        const minDeposit = (requirements.extra as { minDeposit?: string } | undefined)?.minDeposit;
        const target = minDeposit ? BigInt(minDeposit) : request * 5n;
        const maxDeposit = BigInt(ctx!.maxAmountPerPayment!) * 5n;
        if (request > maxDeposit) throw new Error("upstream rejected the deposit");
        const deposit = target > maxDeposit ? maxDeposit : target;
        return { x402Version: 2, payload: { type: "deposit", deposit: { amount: `${deposit}` } } };
      });
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({
            maxCumulativeSpend: { atomic: 1_001n, asset: USDC },
            tracker,
          }),
      });

      const result = await wrapped.createPaymentPayload(2, makeRequirements({ amount: "1001" }));

      expect(result.payload).toMatchObject({ deposit: { amount: "1001" } });
      // 1_001 / 5 rounds up to 201, so upstream's 201 × 5 = 1_005 ceiling still covers 1_001.
      expect(createPaymentPayload).toHaveBeenCalledWith(
        2,
        makeRequirements({ amount: "1001", extra: { minDeposit: "1001" } }),
        { maxAmountPerPayment: "201" },
      );
    });

    it("clamps a custom EVM strategy to the exact cap before signing", async () => {
      const tracker = new SpendTracker();
      await tracker.record({
        atomicAmount: 1_001n,
        asset: USDC.toLowerCase(),
        network: "eip155:8453",
        payTo: "0x1111111111111111111111111111111111111111",
      });

      const fakeSignature = `0x${"11".repeat(65)}` as `0x${string}`;
      const signer: ClientEvmSigner = {
        address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        signTypedData: vi.fn().mockResolvedValue(fakeSignature),
      };
      const depositStrategy = vi.fn(() => 10_000n);
      const scheme = new BatchSettlementEvmScheme(signer, {
        depositPolicy: { depositMultiplier: 5 },
        depositStrategy: withBatchDepositCapStrategy(depositStrategy),
      });
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({
            maxCumulativeSpend: { atomic: 1_001n, asset: USDC },
            tracker,
          }),
      });
      const requirements = makeRequirements({
        amount: "1001",
        extra: {
          name: "USD Coin",
          version: "2",
          receiverAuthorizer: "0x3333333333333333333333333333333333333333",
        },
      });

      const result = await wrapped.createPaymentPayload(2, requirements);

      expect(result.payload).toMatchObject({ type: "deposit", deposit: { amount: "1001" } });
      expect(depositStrategy).toHaveBeenCalledWith(
        expect.objectContaining({ minimumDepositAmount: "1001", maxDeposit: "1005" }),
      );
      expect(signer.signTypedData).toHaveBeenCalled();
    });

    it("does not announce a deposit target when the limit is a multiple of the multiplier", async () => {
      const { scheme, createPaymentPayload } = makeScheme();
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({ maxAmountPerPayment: { atomic: 1_000n, asset: USDC } }),
      });

      await wrapped.createPaymentPayload(2, makeRequirements({ amount: "1000" }));

      expect(createPaymentPayload).toHaveBeenCalledWith(2, makeRequirements({ amount: "1000" }), {
        maxAmountPerPayment: "1000",
      });
    });

    it("leaves a server-announced minDeposit alone when it is already within the limit", async () => {
      const { scheme, createPaymentPayload } = makeScheme();
      const requirements = makeRequirements({ amount: "100", extra: { minDeposit: "300" } });
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({ maxAmountPerPayment: { atomic: 201n, asset: USDC } }),
      });

      await wrapped.createPaymentPayload(2, requirements);

      expect(createPaymentPayload).toHaveBeenCalledWith(2, requirements, {
        maxAmountPerPayment: "201",
      });
    });

    it("blocks payload creation when no cumulative budget remains", async () => {
      const tracker = new SpendTracker();
      for (const atomicAmount of [5_000n, 1_000n]) {
        await tracker.record({
          atomicAmount,
          asset: USDC.toLowerCase(),
          network: "eip155:8453",
          payTo: "0x1111111111111111111111111111111111111111",
        });
      }

      const { scheme, createPaymentPayload } = makeScheme();
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({
            maxCumulativeSpend: { atomic: 5_000n, asset: USDC },
            tracker,
          }),
      });

      await expect(wrapped.createPaymentPayload(2, makeRequirements())).rejects.toMatchObject({
        name: "SpendControlError",
        code: "cumulative_cap",
        details: {
          limit: "0",
          asset: USDC,
          network: "eip155:8453",
          payTo: "0x1111111111111111111111111111111111111111",
        },
      });
      expect(createPaymentPayload).not.toHaveBeenCalled();
    });

    it("uses the tighter of per-payment deposit cap and remaining cumulative budget", async () => {
      const tracker = new SpendTracker();
      await tracker.record({
        atomicAmount: 1_000n,
        asset: USDC.toLowerCase(),
        network: "eip155:8453",
        payTo: "0x1111111111111111111111111111111111111111",
      });

      const { scheme, createPaymentPayload } = makeScheme(async () => ({
        x402Version: 2,
        payload: { type: "deposit", deposit: { amount: "3000" } },
      }));
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({
            maxAmountPerPayment: { atomic: 1_000n, asset: USDC }, // 5_000 deposit cap
            maxCumulativeSpend: { atomic: 3_000n, asset: USDC }, // 3_000 remaining
            tracker,
          }),
      });

      await expect(
        wrapped.createPaymentPayload(2, makeRequirements({ amount: "1000" })),
      ).resolves.toBeDefined();
      expect(createPaymentPayload).toHaveBeenCalledWith(2, makeRequirements({ amount: "1000" }), {
        maxAmountPerPayment: "600",
      });
    });

    it("always allows voucher payloads without touching the ledger", async () => {
      const tracker = new SpendTracker();
      await tracker.record({
        atomicAmount: 10_000n,
        asset: USDC.toLowerCase(),
        network: "eip155:8453",
        payTo: "0x1111111111111111111111111111111111111111",
      });

      const { scheme } = makeScheme(async () => ({
        x402Version: 2,
        payload: { type: "voucher" },
      }));
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () =>
          makeResolvedControls({
            maxCumulativeSpend: { atomic: 10_000n, asset: USDC },
            tracker,
          }),
      });

      await expect(
        wrapped.createPaymentPayload(2, makeRequirements({ amount: "1000" })),
      ).resolves.toEqual({ x402Version: 2, payload: { type: "voucher" } });
    });
  });

  describe("when spendControls is unset", () => {
    it("bounds deposits to depositMultiplier × $1 ($5) for recognized default assets", async () => {
      const { scheme, createPaymentPayload } = makeScheme(
        async () => ({
          x402Version: 2,
          payload: { type: "deposit", deposit: { amount: "5000001" } },
        }),
        () => ({ address: USDC, decimals: 6, symbol: "USDC" }),
      );
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () => undefined,
      });

      await expect(
        wrapped.createPaymentPayload(2, makeRequirements({ amount: "100" })),
      ).rejects.toThrow(SpendControlError);

      expect(createPaymentPayload).toHaveBeenCalledWith(2, makeRequirements({ amount: "100" }), {
        maxAmountPerPayment: "1000000",
      });
    });

    it("bounds deposits to depositMultiplier × requestAmount for non-default assets", async () => {
      const { scheme, createPaymentPayload } = makeScheme(
        async () => ({
          x402Version: 2,
          payload: { type: "deposit", deposit: { amount: "5001" } },
        }),
        () => undefined,
      );
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () => undefined,
      });

      await expect(
        wrapped.createPaymentPayload(2, makeRequirements({ asset: OTHER_ASSET, amount: "1000" })),
      ).rejects.toMatchObject({
        name: "SpendControlError",
        code: "per_payment_cap",
        details: { attempted: "5001", limit: "5000" },
      });

      expect(createPaymentPayload).toHaveBeenCalledWith(
        2,
        makeRequirements({ asset: OTHER_ASSET, amount: "1000" }),
        { maxAmountPerPayment: "1000" },
      );
    });
  });

  describe("dynamic spend controls & proxy delegation", () => {
    it("reads controls dynamically so controls applied after construction take effect", async () => {
      let active: ResolvedSpendControls | undefined;
      const { scheme, createPaymentPayload } = makeScheme(undefined, () => ({
        address: USDC,
        decimals: 6,
        symbol: "USDC",
      }));
      const wrapped = withBatchDepositCap(scheme, {
        getSpendControls: () => active,
      });

      await wrapped.createPaymentPayload(2, makeRequirements());
      expect(createPaymentPayload).toHaveBeenLastCalledWith(2, makeRequirements(), {
        maxAmountPerPayment: "1000000",
      });

      active = makeResolvedControls({ maxAmountPerPayment: { atomic: 200_000n } });
      await wrapped.createPaymentPayload(2, makeRequirements());
      expect(createPaymentPayload).toHaveBeenLastCalledWith(2, makeRequirements(), {
        maxAmountPerPayment: "200000",
      });
    });

    it("delegates other properties such as scheme and refund", () => {
      const { scheme, refund } = makeScheme();
      const wrapped = withBatchDepositCap(scheme);
      expect(wrapped.scheme).toBe("batch-settlement");
      expect(wrapped.refund).toBe(refund);
    });
  });
});
