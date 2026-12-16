import { z } from "zod";

import { ActionEnum, EvmAddressCriterionSchema, EvmNetworkOperatorEnum } from "./evmSchema.js";
import { SolAddressCriterionSchema, SolNetworkCriterionSchema } from "./solanaSchema.js";

/**
 * Schema for the networks a custodial transfer policy can match, as listed by the public spec's `EvmNetworkCriterion`.
 */
export const TransferEvmNetworkEnum = z.enum([
  "base-sepolia",
  "base",
  "ethereum",
  "ethereum-sepolia",
  "avalanche",
  "polygon",
  "optimism",
  "arbitrum",
  "arbitrum-sepolia",
  "zora",
  "bnb",
  "world",
  "world-sepolia",
]);

/**
 * Schema for EVM network criterions in custodial transfer rules.
 */
export const TransferEvmNetworkCriterionSchema = z.object({
  /** The type of criterion, must be "evmNetwork" for EVM network-based rules. */
  type: z.literal("evmNetwork"),
  /** Array of EVM network identifiers to compare the transfer's network against. */
  networks: z.array(TransferEvmNetworkEnum),
  /**
   * The operator to use for evaluating the transfer's network.
   * "in" checks if the network is in the provided list.
   * "not in" checks if the network is not in the provided list.
   */
  operator: EvmNetworkOperatorEnum,
});

/**
 * Enum for the currencies a transferAmount criterion can compare in.
 * "usd" covers usd, usdc and custom stablecoins backed by USD. "eur" covers eur, eurc and custom stablecoins backed by EUR.
 */
export const TransferAmountCurrencyEnum = z.enum(["usd", "eur"]);

/**
 * Enum for the operators a transferAmount criterion can use.
 */
export const TransferAmountOperatorEnum = z.enum([">", ">=", "<", "<=", "=="]);

/**
 * Schema for transferAmount criterions, which compare the larger eligible leg of a custodial transfer.
 */
export const TransferAmountCriterionSchema = z.object({
  /** The type of criterion, must be "transferAmount" for transfer amount-based rules. */
  type: z.literal("transferAmount"),
  /** The currency of the comparison, either "usd" or "eur". */
  currency: TransferAmountCurrencyEnum,
  /**
   * The amount in standard units of the currency, as a non-negative decimal string such as "10000.00".
   * Scientific notation, whitespace, leading zeros and a trailing dot are rejected.
   */
  amount: z.string().regex(/^(0|[1-9][0-9]*)([.][0-9]+)?$/),
  /** The comparison operator. The transfer's larger eligible leg is on the left-hand side. */
  operator: TransferAmountOperatorEnum,
});
export type TransferAmountCriterion = z.infer<typeof TransferAmountCriterionSchema>;

/** Schema for matching a custodial transfer against a list of EVM addresses. */
export const TransferEvmAddressCriterionSchema = EvmAddressCriterionSchema.extend({
  operator: z.literal("in"),
});
export type TransferEvmAddressCriterion = z.infer<typeof TransferEvmAddressCriterionSchema>;

/** Schema for matching a custodial transfer against a list of Solana addresses. */
export const TransferSolAddressCriterionSchema = SolAddressCriterionSchema.extend({
  operator: z.literal("in"),
});
export type TransferSolAddressCriterion = z.infer<typeof TransferSolAddressCriterionSchema>;

/**
 * Schema for criteria used in transfer operations.
 */
export const TransferCriteriaSchema = z
  .array(
    z.discriminatedUnion("type", [
      TransferEvmAddressCriterionSchema,
      TransferEvmNetworkCriterionSchema,
      TransferSolAddressCriterionSchema,
      SolNetworkCriterionSchema,
      TransferAmountCriterionSchema,
    ]),
  )
  .min(1);

/**
 * Type representing a 'transfer' policy rule that can accept or reject custodial transfers
 * based on a set of criteria. Accepted only in policies created with `groupType: "entity"`.
 */
export const TransferRuleSchema = z.object({
  /**
   * Determines whether matching the rule will cause a transfer to be rejected or accepted.
   * "accept" will allow the transfer, "reject" will block it.
   */
  action: ActionEnum,
  /**
   * The operation to which this rule applies.
   * Must be "transfer".
   */
  operation: z.literal("transfer"),
  /**
   * The set of criteria that must all match for this rule to apply.
   */
  criteria: TransferCriteriaSchema,
});
export type TransferRule = z.infer<typeof TransferRuleSchema>;
