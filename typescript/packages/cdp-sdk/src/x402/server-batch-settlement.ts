import { networkFamily } from "./constants.js";
import { getCdpBatchSettlementSchemes } from "./server-extensions.js";

import type { CdpSchemeRegistration } from "./server-extensions.js";
import type { RouteConfig } from "@x402/core/server";
import type { Network } from "@x402/core/types";
import type { Address } from "viem";

export const BATCH_SETTLEMENT_SCHEME = "batch-settlement" as const;

/**
 * Throws unless `network` can serve `batch-settlement` through `createX402Server`.
 * Only EVM can: the facilitator holds the vouchers and claims them. Solana batch is
 * self-managed, so it needs a channel store and a redemption worker that this server
 * does not run.
 *
 * @param network - CAIP-2 network of a `batch-settlement` accept.
 */
export function assertBatchNetworkSupported(network: string): void {
  if (networkFamily(network) !== "evm") {
    throw new Error(
      `batch-settlement on "${network}" is not supported by createX402Server: only EVM ` +
        `networks are, with the facilitator managing vouchers. For self-managed or Solana batch, ` +
        `assemble your own x402ResourceServer with getCdpBatchSettlementSchemes.`,
    );
  }
}

type BatchSettlementAcceptLike = {
  scheme?: unknown;
  network?: unknown;
  payTo?: unknown;
};

/**
 * Validates batch accepts and returns their fixed receiver per network.
 *
 * @param accepts - Route accepts to inspect.
 * @returns Receiver data keyed by network for scheme registration.
 */
export function validateBatchSettlementAccepts(
  accepts: readonly unknown[],
): Map<string, { key: string; payTo: string }> {
  const payToByNetwork = new Map<string, { key: string; payTo: string }>();

  for (const value of accepts) {
    if (!value || typeof value !== "object") continue;
    const accept = value as BatchSettlementAcceptLike;
    if (accept.scheme !== BATCH_SETTLEMENT_SCHEME) continue;
    if (typeof accept.network !== "string") {
      throw new Error("batch-settlement accepts require a string network.");
    }
    const { network } = accept;
    assertBatchNetworkSupported(network);
    if (typeof accept.payTo !== "string") {
      throw new Error(
        `batch-settlement on "${network}" needs a fixed \`payTo\` address, not a function.`,
      );
    }

    const key = accept.payTo.toLowerCase();
    const existing = payToByNetwork.get(network);
    if (existing !== undefined && existing.key !== key) {
      throw new Error(
        `batch-settlement routes on "${network}" use different \`payTo\` addresses ` +
          `(${existing.payTo}, ${accept.payTo}). A network has one batch receiver.`,
      );
    }
    if (existing === undefined) payToByNetwork.set(network, { key, payTo: accept.payTo });
  }

  return payToByNetwork;
}

/**
 * Builds the facilitator-managed `batch-settlement` registrations for the networks a
 * resolved route set advertises.
 *
 * The EVM scheme is bound to one receiver, so two batch accepts on a network must agree
 * on `payTo`, and it must be a fixed address.
 *
 * @param routes - Routes after `payTo` has been filled in.
 * @returns One registration per network that has a batch accept.
 * @throws If a batch accept is not on EVM, has a dynamic `payTo`, or disagrees with another
 *   accept on the same network.
 */
export function planBatchSettlementRegistrations(
  routes: Record<string, RouteConfig>,
): CdpSchemeRegistration[] {
  const accepts = Object.values(routes).flatMap(route =>
    Array.isArray(route.accepts) ? route.accepts : [route.accepts],
  );
  const payToByNetwork = validateBatchSettlementAccepts(accepts);

  const networksByReceiver = new Map<string, { payTo: string; networks: Network[] }>();
  for (const [network, { key, payTo }] of payToByNetwork) {
    const group = networksByReceiver.get(key) ?? { payTo, networks: [] };
    group.networks.push(network as Network);
    networksByReceiver.set(key, group);
  }

  return [...networksByReceiver.values()].flatMap(
    ({ payTo, networks }) =>
      getCdpBatchSettlementSchemes({ evm: { payTo: payTo as Address, networks } }).registrations,
  );
}
