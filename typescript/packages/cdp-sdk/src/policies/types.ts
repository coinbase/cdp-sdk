import { z } from "zod";

import {
  PrepareUserOperationRuleSchema,
  SendEvmTransactionRuleSchema,
  SignEvmHashRuleSchema,
  SignEvmMessageRuleSchema,
  SignEvmTransactionRuleSchema,
  SignEvmTypedDataRuleSchema,
  SendUserOperationRuleSchema,
  SignEndUserEvmTransactionRuleSchema,
  SendEndUserEvmTransactionRuleSchema,
  SignEndUserEvmMessageRuleSchema,
  SignEndUserEvmTypedDataRuleSchema,
  SignEndUserEvmHashRuleSchema,
  SendEndUserEvmAssetRuleSchema,
  SendEndUserOperationRuleSchema,
  CreateEndUserEvmSwapRuleSchema,
} from "./evmSchema.js";
import {
  SendSolTransactionRuleSchema,
  SignSolTransactionRuleSchema,
  SignSolMessageRuleSchema,
  SignEndUserSolTransactionRuleSchema,
  SendEndUserSolTransactionRuleSchema,
  SignEndUserSolMessageRuleSchema,
  SendEndUserSolAssetRuleSchema,
} from "./solanaSchema.js";
import { TransferRuleSchema } from "./transferSchema.js";

/**
 * A single Policy that can be used to govern the behavior of projects and accounts.
 */
export type Policy = {
  /** The unique identifier for the policy. */
  id: string;
  /** An optional human-readable description of the policy. */
  description?: string;
  /** The scope of the policy. Only one project-level policy can exist at any time. */
  scope: PolicyScope;
  /** The current status of the policy. */
  status: "active" | "paused";
  /** The ISO 8601 timestamp when the policy was paused, present only when paused. */
  pausedAt?: string;
  /** The ISO 8601 timestamp when a paused policy resumes automatically, absent for an indefinite pause. */
  resumeAt?: string;
  /** A list of rules that comprise the policy. */
  rules: Rule[];
  /** The ISO 8601 timestamp at which the Policy was created. */
  createdAt: string;
  /** The ISO 8601 timestamp at which the Policy was last updated. */
  updatedAt: string;
};

/**
 * Enum for policy scopes
 */
export const PolicyScopeEnum = z.enum(["project", "account"]);
/**
 * Type representing the scope of a policy.
 * Determines whether the policy applies at the project level or account level.
 */
export type PolicyScope = z.infer<typeof PolicyScopeEnum>;

/**
 * Schema for policy rules
 */
export const RuleSchema = z.discriminatedUnion("operation", [
  SignEvmTransactionRuleSchema,
  SignEvmHashRuleSchema,
  SignEvmMessageRuleSchema,
  SignEvmTypedDataRuleSchema,
  SendEvmTransactionRuleSchema,
  SignSolTransactionRuleSchema,
  SendSolTransactionRuleSchema,
  SignSolMessageRuleSchema,
  PrepareUserOperationRuleSchema,
  SendUserOperationRuleSchema,
  SignEndUserEvmTransactionRuleSchema,
  SendEndUserEvmTransactionRuleSchema,
  SignEndUserEvmMessageRuleSchema,
  SignEndUserEvmTypedDataRuleSchema,
  SignEndUserEvmHashRuleSchema,
  SignEndUserSolTransactionRuleSchema,
  SendEndUserSolTransactionRuleSchema,
  SignEndUserSolMessageRuleSchema,
  SendEndUserEvmAssetRuleSchema,
  SendEndUserOperationRuleSchema,
  CreateEndUserEvmSwapRuleSchema,
  SendEndUserSolAssetRuleSchema,
  TransferRuleSchema,
]);

/**
 * Type representing a policy rule that can accept or reject specific operations
 * based on a set of criteria.
 */
export type Rule = z.infer<typeof RuleSchema>;

/** Maximum number of rules allowed in a single policy. */
export const MAX_POLICY_RULES = 100;

/**
 * Schema for creating or updating a Policy.
 */
export const CreatePolicyBodySchema = z.object({
  /**
   * The scope of the policy.
   * "project" applies to the entire project, "account" applies to specific accounts.
   */
  scope: PolicyScopeEnum,
  /**
   * An optional human-readable description for the policy.
   * Limited to 50 characters of alphanumeric characters, spaces, commas, and periods.
   */
  description: z
    .string()
    .regex(/^[A-Za-z0-9 ,.]{1,50}$/)
    .optional(),
  /**
   * Array of rules that comprise the policy.
   * Limited to a maximum of 100 rules per policy.
   */
  rules: z
    .array(RuleSchema)
    .max(MAX_POLICY_RULES, { message: `A policy can have at most ${MAX_POLICY_RULES} rules` })
    .min(1),
});
/**
 * Type representing the request body for creating a new policy.
 * Contains the scope, optional description, and rules for the policy.
 */
export type CreatePolicyBody = z.infer<typeof CreatePolicyBodySchema>;

export const UpdatePolicyBodySchema = z.object({
  /**
   * An optional human-readable description for the policy.
   * Limited to 50 characters of alphanumeric characters, spaces, commas, and periods.
   */
  description: z
    .string()
    .regex(/^[A-Za-z0-9 ,.]{1,50}$/)
    .optional(),
  /**
   * Array of rules that comprise the policy.
   * Limited to a maximum of 100 rules per policy.
   */
  rules: z
    .array(RuleSchema)
    .max(MAX_POLICY_RULES, { message: `A policy can have at most ${MAX_POLICY_RULES} rules` })
    .min(1),
});
/**
 * Type representing the request body for updating an existing policy.
 * Contains the optional description and rules for the updated policy.
 * Note that the scope cannot be changed once a policy is created.
 */
export type UpdatePolicyBody = z.infer<typeof UpdatePolicyBodySchema>;

/** Schema for pausing a policy. */
export const PausePolicyBodySchema = z.object({
  /** The ISO 8601 timestamp when the policy resumes automatically, absent for an indefinite pause. */
  resumeAt: z
    .string()
    .datetime({ offset: true })
    .refine(value => new Date(value).getTime() > Date.now(), {
      message:
        "resumeAt must be in the future. Please choose a time after now and at most 30 days ahead.",
    })
    .optional(),
});

/** Type representing the request body for pausing a policy. */
export type PausePolicyBody = z.infer<typeof PausePolicyBodySchema>;
