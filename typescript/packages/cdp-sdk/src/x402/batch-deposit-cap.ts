import { assetMatches } from "./guardrails/apply.js";
import { normalizeAsset } from "./guardrails/normalize.js";
import { SpendControlError } from "./guardrails/types.js";

import type { ResolvedSpendControls } from "./guardrails/apply.js";
import type { PaymentRequirements, SchemeNetworkClient } from "@x402/core/types";
import type { BatchSettlementDepositStrategy } from "@x402/evm/batch-settlement/client";

const DEFAULT_DEPOSIT_MULTIPLIER = 5;
type DepositCapCandidate = {
  code: "per_payment_cap" | "cumulative_cap";
  limit: bigint;
  asset: string;
};

export type BatchDepositCapOptions = {
  /**
   * Returns the client's active spend controls at payment time, if any.
   * Read dynamically so controls attached via `applySpendControls(client, ...)`
   * after construction are honored alongside `CdpX402ClientConfig.spendControls`.
   */
  getSpendControls?: () => ResolvedSpendControls | undefined;
  /** Policy deposit multiplier (defaults to 5, matching upstream batch schemes). */
  depositMultiplier?: number;
};

const parseAtomicString = (value: unknown): bigint | undefined => {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return undefined;
  return BigInt(value);
};

const exactBatchDepositCaps = new WeakMap<object, bigint>();

/**
 * Wraps an EVM deposit strategy so its result respects the per-request atomic cap.
 *
 * The cap is keyed by the requirements object passed to the scheme, keeping internal
 * enforcement metadata out of the payment requirements and payload.
 *
 * @param strategy - The caller-configured deposit strategy.
 * @returns A strategy that clamps oversized results before the scheme signs a deposit.
 */
export function withBatchDepositCapStrategy(
  strategy: BatchSettlementDepositStrategy,
): BatchSettlementDepositStrategy {
  return async context => {
    const result = await strategy(context);
    if (result === false || result === undefined) return result;

    const cap = exactBatchDepositCaps.get(context.paymentRequirements);
    if (cap === undefined) return result;

    const amount = typeof result === "bigint" ? result : parseAtomicString(result);
    if (amount === undefined || amount <= cap) return result;
    return typeof result === "bigint" ? cap : cap.toString();
  };
}

const parseRequirementAmount = (requirements: PaymentRequirements): bigint => {
  const untyped = requirements as unknown as { amount?: unknown; maxAmountRequired?: unknown };
  return parseAtomicString(untyped.amount) ?? parseAtomicString(untyped.maxAmountRequired) ?? 0n;
};

const readBatchPayload = (
  result: unknown,
): { type?: unknown; deposit?: { amount?: unknown } } | undefined => {
  if (!result || typeof result !== "object") return undefined;
  const payload = (result as { payload?: unknown }).payload;
  if (!payload || typeof payload !== "object") return undefined;
  return payload as { type?: unknown; deposit?: { amount?: unknown } };
};

/**
 * Computes the default deposit ceiling when no `spendControls` cap applies to the asset:
 * - For recognized default assets (e.g. USDC), `depositMultiplier × $1` ($5 by default),
 *   matching upstream `x402Client`'s default spend cap.
 * - For other assets, `depositMultiplier × requestAmount`, so a server-announced
 *   `extra.minDeposit` cannot lock arbitrary funds beyond the default multiplier.
 *
 * @param scheme - The batch-settlement scheme (used for `findDefaultAsset`).
 * @param requirements - The payment requirements.
 * @param requestAmount - The per-request price in atomic units.
 * @param multiplier - The deposit multiplier.
 * @returns The default deposit ceiling in atomic units.
 */
const defaultDepositCap = (
  scheme: SchemeNetworkClient,
  requirements: PaymentRequirements,
  requestAmount: bigint,
  multiplier: bigint,
): bigint => {
  const defaultAsset = scheme.findDefaultAsset?.(requirements.asset, requirements.network);
  if (
    defaultAsset &&
    typeof defaultAsset.decimals === "number" &&
    Number.isInteger(defaultAsset.decimals) &&
    defaultAsset.decimals >= 0
  ) {
    return 10n ** BigInt(defaultAsset.decimals) * multiplier;
  }
  return requestAmount * multiplier;
};

/**
 * Wraps a `batch-settlement` client scheme so channel deposits are always bounded,
 * while keeping spend-control accounting focused on paid requests (vouchers).
 *
 * `CdpX402Client` disables upstream `x402Client`'s built-in spend controls, which
 * normally populate `context.maxAmountPerPayment`. This wrapper restores that ceiling
 * statelessly:
 * - When `spendControls.maxAmountPerPayment` matches the asset, deposits are capped at
 *   `depositMultiplier × maxAmountPerPayment` (matching `@x402/evm` and `@x402/svm`).
 * - When `spendControls.maxCumulativeSpend` matches the asset, deposits are also capped
 *   at the remaining cumulative spend budget.
 * - When neither cap applies (e.g. `spendControls` is unset), deposits are capped at
 *   `depositMultiplier × $1` ($5) for recognized default assets or
 *   `depositMultiplier × requestAmount` for other assets, preventing a malicious
 *   `extra.minDeposit` from locking unbounded funds.
 *
 * @param scheme - The batch-settlement client scheme to wrap.
 * @param options - Dynamic spend-controls lookup and optional deposit multiplier.
 * @returns A proxy that enforces deposit bounds and delegates every other member.
 */
export function withBatchDepositCap<T extends SchemeNetworkClient>(
  scheme: T,
  options?: BatchDepositCapOptions,
): T {
  const rawMultiplier = options?.depositMultiplier ?? DEFAULT_DEPOSIT_MULTIPLIER;
  if (!Number.isInteger(rawMultiplier) || rawMultiplier < 1) {
    throw new Error(
      `batch-settlement depositMultiplier must be a positive integer, got ${rawMultiplier}.`,
    );
  }
  const multiplier = BigInt(rawMultiplier);

  return new Proxy(scheme, {
    get(target, property, receiver) {
      if (property !== "createPaymentPayload") {
        return Reflect.get(target, property, receiver);
      }
      return async (
        x402Version: number,
        requirements: Parameters<T["createPaymentPayload"]>[1],
        context?: Parameters<T["createPaymentPayload"]>[2],
      ) => {
        const controls = options?.getSpendControls?.();
        const requestAmount = parseRequirementAmount(requirements);
        const normalizedAsset = normalizeAsset(requirements.asset);

        const candidates: DepositCapCandidate[] = [];
        const perPaymentCap = controls?.maxAmountPerPayment;
        if (perPaymentCap && assetMatches(perPaymentCap.asset, requirements.asset)) {
          const limit = perPaymentCap.atomic * multiplier;
          candidates.push({
            code: "per_payment_cap",
            limit,
            asset: perPaymentCap.asset ?? requirements.asset,
          });
        }

        const cumulativeCap = controls?.maxCumulativeSpend;
        if (controls && cumulativeCap && assetMatches(cumulativeCap.asset, requirements.asset)) {
          const since =
            controls.maxCumulativeSpendWindowMs !== undefined
              ? Date.now() - controls.maxCumulativeSpendWindowMs
              : undefined;
          const spentInLedger = await controls.tracker.total({ asset: normalizedAsset, since });
          /*
           * `applySpendControls`'s beforeHook already recorded this request's price in the ledger,
           * and the deposit covers that request, so exclude it from prior spend.
           */
          const spentBeforeRequest =
            spentInLedger > requestAmount ? spentInLedger - requestAmount : 0n;
          const limit =
            cumulativeCap.atomic > spentBeforeRequest
              ? cumulativeCap.atomic - spentBeforeRequest
              : 0n;
          candidates.push({
            code: "cumulative_cap",
            limit,
            asset: cumulativeCap.asset ?? requirements.asset,
          });
        }

        if (candidates.length === 0) {
          const limit = defaultDepositCap(target, requirements, requestAmount, multiplier);
          candidates.push({ code: "per_payment_cap", limit, asset: requirements.asset });
        }

        const selectedCap = candidates.reduce((smallest, candidate) =>
          candidate.limit < smallest.limit ? candidate : smallest,
        );
        if (selectedCap.limit === 0n) {
          const capName =
            selectedCap.code === "cumulative_cap"
              ? "remaining cumulative spend budget"
              : "deposit cap";
          throw new SpendControlError(
            selectedCap.code,
            `Batch-settlement payment blocked because the ${capName} is 0 for asset ${selectedCap.asset}`,
            {
              limit: selectedCap.limit.toString(),
              asset: selectedCap.asset,
              network: requirements.network,
              payTo: requirements.payTo,
            },
          );
        }

        /*
         * Upstream derives its deposit ceiling as `maxAmountPerPayment × multiplier`, so a limit
         * that is not a multiple of `multiplier` has no exact `maxAmountPerPayment`. Round it up,
         * so upstream never rejects a deposit the limit still covers, and pin the exact limit by
         * announcing it as the deposit target whenever the natural target would overshoot it.
         * The announced target only reaches the scheme (the payload's `accepted` keeps the
         * server's requirements) and never exceeds what upstream would have proposed anyway.
         */
        const contextMaxPerPayment = (selectedCap.limit + multiplier - 1n) / multiplier;
        const announcedMinDeposit = parseAtomicString(requirements.extra?.minDeposit);
        const naturalTarget =
          announcedMinDeposit !== undefined &&
          announcedMinDeposit > 0n &&
          announcedMinDeposit >= requestAmount
            ? announcedMinDeposit
            : requestAmount * multiplier;
        const pinsLimit =
          selectedCap.limit % multiplier !== 0n &&
          selectedCap.limit >= requestAmount &&
          naturalTarget > selectedCap.limit;
        const schemeRequirements = {
          ...requirements,
          ...(pinsLimit
            ? { extra: { ...requirements.extra, minDeposit: selectedCap.limit.toString() } }
            : {}),
        } as typeof requirements;
        exactBatchDepositCaps.set(schemeRequirements, selectedCap.limit);

        const effectiveContext = {
          ...context,
          maxAmountPerPayment: contextMaxPerPayment.toString(),
        };

        const result = await target.createPaymentPayload(
          x402Version,
          schemeRequirements,
          effectiveContext,
        );

        const payload = readBatchPayload(result);
        const depositAmount =
          payload?.type === "deposit" ? parseAtomicString(payload.deposit?.amount) : undefined;

        if (depositAmount !== undefined && depositAmount > selectedCap.limit) {
          const message =
            selectedCap.code === "cumulative_cap"
              ? `Batch-settlement deposit ${depositAmount} exceeds remaining cumulative spend budget ${selectedCap.limit}`
              : `Batch-settlement deposit ${depositAmount} exceeds deposit cap ${selectedCap.limit}`;
          throw new SpendControlError(
            selectedCap.code,
            `${message} for asset ${selectedCap.asset}`,
            {
              attempted: depositAmount.toString(),
              limit: selectedCap.limit.toString(),
              asset: selectedCap.asset,
              network: requirements.network,
              payTo: requirements.payTo,
            },
          );
        }

        return result;
      };
    },
  });
}
