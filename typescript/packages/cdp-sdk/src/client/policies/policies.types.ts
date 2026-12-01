/**
 * @module Types
 */

import {
  OpenApiPoliciesMethods,
  PolicyGroupType,
  PolicySimulationResult,
  SimulatePoliciesRequest,
} from "../../openapi-client/index.js";
import { CreatePolicyBody, Policy, PolicyScope, UpdatePolicyBody } from "../../policies/types.js";

/**
 * The PoliciesClient type, where all OpenApiPoliciesMethods methods are wrapped.
 */
export type PoliciesClientInterface = Omit<
  typeof OpenApiPoliciesMethods,
  | "createPolicy" // mapped to createPolicy
  | "listPolicies" // mapped to listPolicies
  | "getPolicyById" // mapped to getPolicyById
  | "deletePolicy" // mapped to deletePolicy
  | "updatePolicy" // mapped to updatePolicy
  | "simulatePolicies" // mapped to simulate
  | "pausePolicy" // mapped to pausePolicy
  | "resumePolicy" // mapped to resumePolicy
> & {
  listPolicies: (options: ListPoliciesOptions) => Promise<ListPoliciesResult>;
  createPolicy: (options: CreatePolicyOptions) => Promise<Policy>;
  getPolicyById: (options: GetPolicyByIdOptions) => Promise<Policy>;
  deletePolicy: (options: DeletePolicyOptions) => Promise<void>;
  updatePolicy: (options: UpdatePolicyOptions) => Promise<Policy>;
  pausePolicy: (options: PausePolicyOptions) => Promise<Policy>;
  resumePolicy: (options: ResumePolicyOptions) => Promise<Policy>;
  simulate: (options: SimulatePoliciesOptions) => Promise<PolicySimulationResult>;
};

/** Options for simulating policies against an operation. */
export type SimulatePoliciesOptions = SimulatePoliciesRequest & {
  /**
   * Selects the policy group the simulation targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
};

export interface ListPoliciesOptions {
  /** The page size to paginate through the accounts. */
  pageSize?: number;
  /** The page token to paginate through the accounts. */
  pageToken?: string;
  /**
   * The scope of the policies to return. If `project`, the response will include exactly one policy, which is the project-level policy. If `account`, the response will include all account-level policies for the developer's CDP Project.
   */
  scope?: PolicyScope;
  /**
   * Selects the policy group the request targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
}

/**
 * The result of listing policies.
 */
export interface ListPoliciesResult {
  /** The list of policies matching the query parameters. */
  policies: Policy[];
  /**
   * The next page token to paginate through the policies.
   * If undefined, there are no more policies to paginate through.
   */
  nextPageToken?: string;
}

/**
 * Options for creating a Policy.
 */
export interface CreatePolicyOptions {
  /**
   * The idempotency key to ensure the request is processed exactly once.
   * Used to safely retry requests without accidentally performing the same operation twice.
   */
  idempotencyKey?: string;
  /**
   * The policy definition to create.
   * Contains the scope, description, and rules for the policy.
   */
  policy: CreatePolicyBody;
  /**
   * Selects the policy group the request targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
}

/**
 * Options for retrieving a Policy by ID.
 */
export interface GetPolicyByIdOptions {
  /**
   * The unique identifier of the policy to retrieve.
   * This is a UUID that's generated when the policy is created.
   */
  id: string;
  /**
   * Selects the policy group the request targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
}

/**
 * Options for deleting a Policy.
 */
export interface DeletePolicyOptions {
  /**
   * The unique identifier of the policy to delete.
   * This is a UUID that's generated when the policy is created.
   */
  id: string;
  /**
   * The idempotency key to ensure the request is processed exactly once.
   * Used to safely retry requests without accidentally performing the same operation twice.
   */
  idempotencyKey?: string;
  /**
   * Selects the policy group the request targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
}

/**
 * Options for updating a Policy.
 */
export interface UpdatePolicyOptions {
  /**
   * The unique identifier of the policy to update.
   * This is a UUID that's generated when the policy is created.
   */
  id: string;
  /**
   * The updated policy definition.
   * Contains the description and rules for the policy.
   */
  policy: UpdatePolicyBody;
  /**
   * The idempotency key to ensure the request is processed exactly once.
   * Used to safely retry requests without accidentally performing the same operation twice.
   */
  idempotencyKey?: string;
  /**
   * Selects the policy group the request targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
}

/**
 * Options for pausing a Policy.
 */
export interface PausePolicyOptions {
  /**
   * The unique identifier of the policy to pause, a UUID generated when the policy is created.
   */
  id: string;
  /**
   * The automatic resume time as an ISO 8601 timestamp or Date, in the future and at most 30 days ahead; omit to pause indefinitely.
   */
  resumeAt?: string | Date;
  /**
   * The idempotency key to ensure the request is processed exactly once when safely retrying requests.
   */
  idempotencyKey?: string;
  /**
   * Selects the policy group the request targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
}

/**
 * Options for resuming a Policy.
 */
export interface ResumePolicyOptions {
  /**
   * The unique identifier of the policy to resume, a UUID generated when the policy is created.
   */
  id: string;
  /**
   * The idempotency key to ensure the request is processed exactly once when safely retrying requests.
   */
  idempotencyKey?: string;
  /**
   * Selects the policy group the request targets. Omit it for the project group.
   * Use `entity` for the policies of an entity's custodial accounts.
   */
  groupType?: PolicyGroupType;
}
